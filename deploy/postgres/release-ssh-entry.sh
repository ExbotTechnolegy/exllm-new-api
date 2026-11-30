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
    deploy:2) [[ $sha =~ ^[a-f0-9]{40}$ ]] || die "Invalid release commit" ;;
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
    cat > "$tmp" && { [[ ! -e $path ]] || chmod --reference="$path" "$tmp"; } &&
        sync -d "$tmp" && mv -fT -- "$tmp" "$path" && return 0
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
    docker inspect --format '{{.Image}}' -- "$container"
}

health() {
    local request=(curl --noproxy '*' -fsS --max-time 10 --resolve "$host:443:127.0.0.1")
    "${request[@]}" "https://$host/api/status" |
        jq -e --arg version "$2" '.success == true and .data.version == $version' >/dev/null || return
    if ! "${request[@]}" "https://$host/" | cmp -s -- "$1/landing/public.html" -; then
        echo "Static content mismatch on /" >&2
        return 1
    fi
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
    copy_container=$(docker create --platform linux/amd64 "$image_id")
    docker cp "$copy_container:/exllm-site/." "$staging/"
    docker rm "$copy_container" >/dev/null
    copy_container=
    invalid=$(find "$staging" ! -type f ! -type d -print -quit)
    [[ -z $invalid ]] || die "Invalid static file type"
    [[ -f $staging/landing/public.html ]] || die "Image is missing the homepage"
    find "$staging" -type d -exec chmod 755 {} +
    find "$staging" -type f -exec chmod 644 {} +
    shopt -s dotglob nullglob
    for entry in "$staging"/*; do
        case "${entry##*/}" in landing|docs|logo.svg|favicon.ico|exai-wordmark-light.svg|exbot-auth-v3.css) ;;
            *) die "Image contains an unexpected static path" ;;
        esac
    done
    if [[ -e $staging/docs && ! -f $staging/docs/index.html ]]; then
        die "Image is missing the public docs index"
    fi
    for entry in "$current_site"/*; do
        [[ ${entry##*/} == models || -e $staging/${entry##*/} ]] || cp -a -- "$entry" "$staging/"
    done
    site=exllm-${sha:0:12}-${staging##*.}
    mv -T -- "$staging" "$releases/$site"
    staging=
    target=$(jq -nc --arg commit "$sha" --arg image "$image" --arg image_id "$image_id" \
        --arg version "$version" --arg site "$site" '{$commit,$image,$image_id,$version,$site}')
}

activate() {
    local image id version site link_dir
    read -r image id version site < <(jq -er '[.image,.image_id,.version,.site] | @tsv' <<< "$1") || return
    [[ $image =~ ^[a-zA-Z0-9._:/@-]+$ && $version =~ $version_pattern ]] || return 1
    site=$(site_path "$releases/$site") || return
    [[ $(docker image inspect --format '{{.Id}}' "$image") == "$id" &&
       $(grep -c '^EXAI_IMAGE=' "$runtime_env") == 1 ]] || return 1
    if ! grep -Fxq "EXAI_IMAGE=$image" "$runtime_env"; then
        sed "s|^EXAI_IMAGE=[^\r]*|EXAI_IMAGE=$image|" "$runtime_env" | write_file "$runtime_env" || return
    fi
    timeout 120 "${compose[@]}" up -d --no-deps --no-build --pull never --wait --wait-timeout 90 new-api \
        >/dev/null 2>&1 || return
    [[ $(running_image) == "$id" ]] || return 1
    link_dir=$(mktemp -d "$site_root/.switch.XXXXXX") || return
    if ! ln -s -- "$site" "$link_dir/current" || ! mv -fT -- "$link_dir/current" "$pointer"; then
        rm -r -- "$link_dir"
        return 1
    fi
    rmdir -- "$link_dir"
    health "$site" "$version"
}

[[ -L $pointer ]] || die "The site's current pointer must be a symlink"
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
[[ ${current_site##*/} == "$(jq -r .site <<< "$before")" &&
   $(running_image) == "$(jq -r .image_id <<< "$before")" ]] || die "Current release changed outside this receiver"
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
