#!/bin/bash
set -euo pipefail
umask 077
export LC_ALL=C
unset TAR_OPTIONS

die() { printf '%s\n' "$*" >&2; exit 1; }
receiver=/usr/local/libexec/exai-release/release-ssh-entry.sh
if [[ $# == 0 ]]; then
    case ${SSH_ORIGINAL_COMMAND-} in
        rollback) exec sudo -n -- "$receiver" rollback ;;
        deploy\ *)
            [[ $SSH_ORIGINAL_COMMAND =~ ^deploy\ ([a-f0-9]{40})$ ]] &&
                exec sudo -n -- "$receiver" deploy "${BASH_REMATCH[1]}" ;;
    esac
    die "Unsupported EXAI release command"
fi
(( EUID == 0 )) || die "Root is required for the release receiver"
operation=$1
sha=${2-}
case "$operation:$#" in
    rollback:1) ;;
    deploy:2|bootstrap:2) [[ $sha =~ ^[a-f0-9]{40}$ ]] || die "Invalid release commit" ;;
    *) die "Invalid release command" ;;
esac

config=$(jq -er '[.site_root,.state_dir,.compose_env,.compose_file,.compose_project,.origin_host]
    | map(select(type == "string" and length > 0 and (test("[\r\n]") | not)))
    | select(length == 6) | .[]' /etc/exai-release.json) || die "Invalid release configuration"
mapfile -t settings <<< "$config"
site_root=$(realpath -e -- "${settings[0]}")
private=$(realpath -e -- "${settings[1]}")
runtime_env=$(realpath -e -- "${settings[2]}")
compose=(docker compose -p "${settings[4]}" --env-file "$runtime_env" -f "${settings[3]}")
host=${settings[5]}
[[ $host =~ ^[a-zA-Z0-9][a-zA-Z0-9.-]*$ ]] || die "Invalid origin hostname"
releases=$(realpath -e -- "$site_root/releases")
pointer=$site_root/current
state_path=$private/state.json
exec 9>>"$site_root/.release.lock"
flock 9

image_archive=new-api-image-linux-amd64.tar.gz
binary_archive=new-api-linux-amd64.tar.gz
site_archive=exllm-site.tar.gz
archive_limit=$((512 * 1024 * 1024))
pages=(/ /models/ /docs/)
page_files=(landing/public.html models/index.html docs/index.html)
version_pattern='^[a-zA-Z0-9][a-zA-Z0-9._+-]{0,79}$'
work=
staging=
trap '[[ -z $staging ]] || rm -r -- "$staging"; [[ -z $work ]] || rm -r -- "$work"' EXIT

write_file() {
    local path=$1 tmp
    tmp=$(mktemp "$path.XXXXXX") || return
    if cat > "$tmp" && { [[ ! -e $path ]] || chmod --reference="$path" "$tmp"; } &&
       sync -d "$tmp" && mv -fT -- "$tmp" "$path"; then
        return 0
    fi
    rm -- "$tmp"
    return 1
}

site_path() {
    local path
    path=$(realpath -e -- "$1") || return
    [[ -d $path && ${path%/*} == "$releases" ]] || return 1
    printf '%s\n' "$path"
}

running_image() {
    local container
    container=$("${compose[@]}" ps -q new-api) || return
    [[ $container =~ ^[0-9a-f]{12,64}$ ]] || return 1
    docker inspect --format '{{.Image}} {{.Config.Image}}' "$container"
}

request() {
    curl --noproxy '*' -fsS --max-time 10 --resolve "$host:443:127.0.0.1" "https://$host$1"
}

health() {
    local site=$1 expected=${2-} version i route
    version=$(request /api/status | jq -er 'select(.success == true) | .data.version | strings') || return
    [[ $version =~ $version_pattern && ( -z $expected || $version == "$expected" ) ]] || return 1
    for i in "${!pages[@]}"; do
        if ! request "${pages[i]}" | cmp -s -- "$site/${page_files[i]}" -; then
            printf 'Static content mismatch on %s\n' "${pages[i]}" >&2
            return 1
        fi
    done
    for route in /sign-in /keys; do
        request "$route" | grep -Fi '<html' >/dev/null || return
    done
    printf '%s\n' "$version"
}

# Inspect GNU tar's escaped listing before extracting into an empty directory.
validate_archive() {
    local mode size name root limit total=0
    local -A seen=()
    local listing='^([^[:space:]]+)[[:space:]]+[^[:space:]]+[[:space:]]+([0-9]+)[[:space:]]+[^[:space:]]+[[:space:]]+[^[:space:]]+[[:space:]](.*)$'
    tar --numeric-owner --quoting-style=escape -tvf "$1" |
        while IFS= read -r line || [[ -n $line ]]; do
            [[ $line =~ $listing ]] || die "Invalid tar entry"
            mode=${BASH_REMATCH[1]:0:1} size=${BASH_REMATCH[2]} name=${BASH_REMATCH[3]}
            name=${name%/}
            [[ /$name/ != */../* && /$name/ != */./* && $name != /* && $name != *//* ]] ||
                die "Unsafe tar member path"
            [[ -n $name && -z ${seen["$name"]+x} && ${#size} -le 9 ]] || die "Invalid tar entry"
            seen["$name"]=1
            if [[ $2 == package ]]; then
                limit=$archive_limit
                case "$name" in
                    "$image_archive"|"$binary_archive"|"$site_archive") ;;
                    BUILD-METADATA|SHA256SUMS) limit=4096 ;;
                    *) die "Unexpected release package member" ;;
                esac
                [[ $mode == - && $size -gt 0 && $size -le $limit ]] || die "Invalid release package member"
            else
                [[ $mode == d || $mode == - ]] || die "Static archive must contain only files and directories"
                if [[ $name == exllm-site && $mode == d ]]; then continue; fi
                [[ $name == exllm-site/* ]] || die "Unexpected static archive path"
                root=${name#exllm-site/}; root=${root%%/*}
                case "$root" in landing|models|docs|logo.svg|favicon.ico|exbot-auth-v3.css) ;;
                    *) die "Unexpected static archive path" ;;
                esac
                total=$((total + size))
                (( total <= archive_limit && ${#seen[@]} <= 30000 )) || die "Static archive exceeds size limit"
            fi
        done
}

prepare() {
    local version image image_id hashes site entry name
    work=$(mktemp -d "$private/.release.XXXXXX")
    # The extra byte distinguishes a full-sized stream from a truncated oversized one.
    local max=$((3 * archive_limit + 65536))
    head -c "$((max + 1))" > "$work/package.tar"
    (( $(stat -c %s "$work/package.tar") <= max )) || die "Release package exceeds size limit"
    validate_archive "$work/package.tar" package
    tar --no-same-owner --no-same-permissions --keep-old-files -xf "$work/package.tar" -C "$work"
    (
        cd "$work" &&
        [[ $(sed -n 's/^source_commit=//p' BUILD-METADATA) == "$sha" &&
           $(sed -n 's/^platform=//p' BUILD-METADATA) == linux/amd64 ]] &&
        hashes=$(awk 'NF != 2 || length($1) != 64 || $1 ~ /[^0-9a-f]/ { exit 1 } { print $2 }' SHA256SUMS | sort) &&
        [[ $hashes == "$(printf '%s\n' "$image_archive" "$binary_archive" "$site_archive" | sort)" ]] &&
        sha256sum --strict --check --status SHA256SUMS
    ) || die "Invalid release metadata or archive checksum"
    version=$(sed -n 's/^application_version=//p' "$work/BUILD-METADATA")
    [[ $version =~ $version_pattern ]] || die "Invalid build version"
    image=exllm-release:$sha
    jq -e --arg image "$image" 'all(.current,.previous; .image != $image)' <<< "$state" >/dev/null ||
        die "Commit is already retained"
    docker load -i "$work/$image_archive" >/dev/null
    image_id=$(docker image inspect "$image" | jq -er --arg sha "$sha" --arg version "$version" '
        .[0] | select(.Os == "linux" and .Architecture == "amd64"
            and .Config.Labels["org.opencontainers.image.revision"] == $sha
            and .Config.Labels["org.opencontainers.image.version"] == $version) | .Id') ||
        die "Unexpected product image"

    validate_archive "$work/$site_archive" site
    staging=$(mktemp -d "$releases/.stage.XXXXXX")
    mkdir "$staging/site"
    tar --no-same-owner --no-same-permissions --keep-old-files --strip-components=1 \
        -xf "$work/$site_archive" -C "$staging/site"
    [[ -d $staging/site/landing && -d $staging/site/models ]] || die "Static package is missing public pages"
    find "$staging/site" -type d -exec chmod 755 {} +
    find "$staging/site" -type f -exec chmod 644 {} +
    shopt -s dotglob nullglob
    for entry in "$current_site"/*; do
        name=${entry##*/}
        [[ -e $staging/site/$name || -L $staging/site/$name ]] || cp -a -- "$entry" "$staging/site/"
    done
    shopt -u dotglob nullglob
    for entry in "${page_files[@]}"; do
        [[ -f $staging/site/$entry ]] || die "Static release is missing a required page"
    done
    site=exllm-${sha:0:12}-${staging##*.}
    mv -T -- "$staging/site" "$releases/$site"
    target=$(release_record "$sha" "$image" "$image_id" "$version" "$site")
}

release_record() {
    jq -nc --arg commit "$1" --arg image "$2" --arg image_id "$3" --arg version "$4" --arg site "$5" \
        '{$commit,$image,$image_id,$version,$site}'
}

activate() {
    local image id version site link_dir running
    read -r image id version site < <(jq -er '[.image,.image_id,.version,.site] | @tsv' <<< "$1") || return
    [[ $image =~ ^[a-zA-Z0-9._:/@-]+$ && $version =~ $version_pattern ]] || return 1
    site=$(site_path "$releases/$site") || return
    running=$(docker image inspect --format '{{.Id}}' "$image") || return
    [[ $running == "$id" && $(grep -c '^EXAI_IMAGE=' "$runtime_env") == 1 ]] || return 1
    if ! grep -Fxq "EXAI_IMAGE=$image" "$runtime_env"; then
        sed "s|^EXAI_IMAGE=[^\r]*|EXAI_IMAGE=$image|" "$runtime_env" | write_file "$runtime_env" || return
    fi
    if ! timeout 120 "${compose[@]}" up -d --no-deps --no-build --pull never --wait --wait-timeout 90 new-api \
        >/dev/null 2>&1; then
        echo "New API did not start and pass its container health check" >&2
        return 1
    fi
    running=$(running_image) || return
    [[ ${running%% *} == "$id" ]] || return 1
    link_dir=$(mktemp -d "$site_root/.switch.XXXXXX") || return
    if ! ln -s -- "$site" "$link_dir/current" || ! mv -fT -- "$link_dir/current" "$pointer"; then
        rm -r -- "$link_dir"
        return 1
    fi
    rmdir -- "$link_dir"
    health "$site" "$version" >/dev/null
}

[[ -L $pointer ]] || die "The site's current pointer must be a symlink"
if [[ $operation == bootstrap ]]; then
    [[ ! -e $state_path ]] || die "Release state has already been initialized"
    read -r id image < <(running_image) || die "Expected one running New API container"
    revision=$(docker image inspect "$id" | jq -r '.[0].Config.Labels["org.opencontainers.image.revision"] // ""')
    [[ $revision == "$sha" || $image == *:"$sha" ]] || die "Baseline commit does not match the local image"
    current_site=$(site_path "$pointer")
    version=$(health "$current_site") || die "Baseline health check failed"
    release_record "$sha" "$image" "$id" "$version" "${current_site##*/}" |
        jq '{current: ., previous: null}' | write_file "$state_path"
    printf 'Recorded baseline %s (%s)\n' "$sha" "$version"
    exit 0
fi

state=$(jq -ce . "$state_path")
before=$(jq -ce .current <<< "$state")
if jq -e .pending <<< "$state" >/dev/null; then
    echo "Restoring interrupted release"
    activate "$before" || die "Unable to restore interrupted release"
    state=$(jq -c 'del(.pending)' <<< "$state")
    write_file "$state_path" <<< "$state"
    [[ $operation != rollback ]] || exit 0
fi
current_site=$(site_path "$pointer")
running=$(running_image)
[[ ${current_site##*/} == "$(jq -r .site <<< "$before")" &&
   ${running%% *} == "$(jq -r .image_id <<< "$before")" ]] || die "Current release changed outside this receiver"
if [[ $operation == deploy ]]; then
    prepare
else
    target=$(jq -ce .previous <<< "$state") || die "No previous release is available"
fi
jq --argjson target "$target" '.pending = $target' <<< "$state" | write_file "$state_path"
if activate "$target" &&
   jq -n --argjson current "$target" --argjson previous "$before" '{$current,$previous}' | write_file "$state_path"; then
    printf 'Active: %s; previous: %s\n' "$(jq -r .commit <<< "$target")" "$(jq -r .commit <<< "$before")"
else
    echo "Activation failed; restoring the previous release" >&2
    activate "$before" && write_file "$state_path" <<< "$state" || die "Automatic restore failed; release remains pending"
    die "Restored and verified the previous release"
fi
