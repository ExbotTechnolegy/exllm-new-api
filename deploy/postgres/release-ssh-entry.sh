#!/bin/bash
set -euo pipefail
umask 077
export LC_ALL=C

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

version_pattern='^[a-zA-Z0-9][a-zA-Z0-9._+-]{0,79}$'
copy_container=
staging=
trap '[[ -z $copy_container ]] || docker rm "$copy_container" >/dev/null; [[ -z $staging ]] || rm -r -- "$staging"' EXIT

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
    local site=$1 expected=${2-} version
    version=$(request /api/status | jq -er 'select(.success == true) | .data.version | strings') || return
    [[ $version =~ $version_pattern && ( -z $expected || $version == "$expected" ) ]] || return 1
    if ! request / | cmp -s -- "$site/landing/public.html" -; then
        echo "Static content mismatch on /" >&2
        return 1
    fi
    printf '%s\n' "$version"
}

prepare() {
    local image=exllm-release:$sha info image_id version site entry invalid
    jq -e --arg image "$image" 'all(.current,.previous; .image != $image)' <<< "$state" >/dev/null ||
        die "Commit is already retained"
    docker load --quiet >/dev/null
    info=$(docker image inspect "$image" | jq -er --arg sha "$sha" '
        .[0] | select(.Os == "linux" and .Architecture == "amd64"
            and .Config.Labels["org.opencontainers.image.revision"] == $sha)
        | [.Id, .Config.Labels["org.opencontainers.image.version"]] | @tsv') ||
        die "Unexpected product image"
    read -r image_id version <<< "$info"
    [[ $image_id =~ ^sha256:[a-f0-9]{64}$ && $version =~ $version_pattern ]] || die "Invalid product image metadata"

    staging=$(mktemp -d "$releases/.stage.XXXXXX")
    mkdir "$staging/site"
    copy_container=$(docker create --platform linux/amd64 "$image_id")
    docker cp "$copy_container:/exllm-site/." "$staging/site/"
    docker rm "$copy_container" >/dev/null
    copy_container=
    invalid=$(find "$staging/site" ! -type f ! -type d -print -quit)
    [[ -z $invalid ]] || die "Invalid static file type"
    [[ -f $staging/site/landing/public.html && -f $staging/site/models/index.html ]] ||
        die "Image is missing public pages"
    find "$staging/site" -type d -exec chmod 755 {} +
    find "$staging/site" -type f -exec chmod 644 {} +
    shopt -s dotglob nullglob
    for entry in "$staging/site"/*; do
        case "${entry##*/}" in landing|models|logo.svg|favicon.ico|exbot-auth-v3.css) ;;
            *) die "Image contains an unexpected static path" ;;
        esac
    done
    for entry in "$current_site"/*; do
        [[ -e $staging/site/${entry##*/} ]] || cp -a -- "$entry" "$staging/site/"
    done
    shopt -u dotglob nullglob
    site=exllm-${sha:0:12}-${staging##*.}
    mv -T -- "$staging/site" "$releases/$site"
    target=$(release_record "$sha" "$image" "$image_id" "$version" "$site" | jq -c '.managed = true')
}

release_record() {
    jq -nc --arg commit "$1" --arg image "$2" --arg image_id "$3" --arg version "$4" --arg site "$5" \
        '{$commit,$image,$image_id,$version,$site}'
}

retire_previous() {
    local retired commit image id site dir containers details sources source live_site links
    retired=$(jq -er '.previous | select(.managed == true) | [.commit,.image,.image_id,.site] | @tsv' <<< "$state") ||
        return 0
    read -r commit image id site <<< "$retired"
    [[ $commit =~ ^[a-f0-9]{40}$ && $image == "exllm-release:$commit" && $id =~ ^sha256:[a-f0-9]{64}$ &&
       $site =~ ^exllm-${commit:0:12}-[a-zA-Z0-9]+$ ]] || return 0
    jq -es --arg image "$image" --arg id "$id" --arg site "$site" \
        'all(.[]; .image != $image and .image_id != $id and .site != $site)' \
        <<< "$before"$'\n'"$target" >/dev/null || return 0
    dir=$(site_path "$releases/$site") || return 0
    [[ $dir == "$releases/$site" && ! -L $dir ]] || return 0
    [[ $(docker image inspect --format '{{.Id}}' "$image") == "$id" ]] || return 0
    live_site=$(site_path "$pointer") || return
    links=$(find "$current_site" "$live_site" -type l -print) || return
    while IFS= read -r source; do
        [[ -n $source ]] || continue
        source=$(realpath -m -- "$source") || return
        [[ $source != "$dir" && $source != "$dir/"* ]] || return 0
    done <<< "$links"
    containers=$(docker ps -aq) || return
    if [[ -n $containers ]]; then
        local -a ids
        mapfile -t ids <<< "$containers"
        details=$(docker container inspect "${ids[@]}" | jq -c '[.[] | {image: .Image, sources: [.Mounts[]?.Source]}]') ||
            return
        jq -e --arg id "$id" 'all(.[]; .image != $id)' <<< "$details" >/dev/null || return 0
        sources=$(jq -r '.[].sources[]' <<< "$details") || return
        while IFS= read -r source; do
            [[ -n $source ]] || continue
            source=$(realpath -m -- "$source") || return
            [[ $source != "$dir" && $source != "$dir/"* && $dir != "${source%/}/"* ]] || return 0
        done <<< "$sources"
    fi
    docker image rm --no-prune "$image" >/dev/null && rm -r -- "$dir" || return
    printf 'Removed retired release %s\n' "$commit"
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
    if [[ $operation == deploy ]]; then
        retire_previous || echo "Release activated; could not remove the retired release" >&2
    fi
else
    echo "Activation failed; restoring the previous release" >&2
    activate "$before" && write_file "$state_path" <<< "$state" || die "Automatic restore failed; release remains pending"
    die "Restored and verified the previous release"
fi
