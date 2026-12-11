#!/bin/sh
# Builds the versioned ByteCraft images from a clean checkout and writes local
# release artifacts. It never pushes or publishes anything (ADR 071).
set -eu
cd "$(dirname "$0")/../.."

version=$(sed -n 's/^  "version": "\(.*\)",$/\1/p' package.json)
test -n "$version" || { echo "package.json has no version" >&2; exit 1; }
if [ -n "$(git status --porcelain)" ] && [ "${BYTECRAFT_ALLOW_DIRTY:-}" != 1 ]; then
    echo "The working tree has changes; commit them or set BYTECRAFT_ALLOW_DIRTY=1 for a rehearsal build" >&2
    exit 1
fi
revision=$(git rev-parse HEAD)
architecture=$(docker version --format '{{.Server.Arch}}')
output=${BYTECRAFT_RELEASE_DIR:-release}/$version
mkdir -p "$output"

for target in api web; do
    docker build --target "$target" \
        --build-arg "BYTECRAFT_VERSION=$version" \
        --build-arg "BYTECRAFT_REVISION=$revision" \
        -t "bytecraft-$target:$version" .
done

archive=$output/bytecraft-$version-linux-$architecture.tar.gz
docker save "bytecraft-api:$version" "bytecraft-web:$version" | gzip -n > "$archive"
{
    echo "version=$version"
    echo "revision=$revision"
    echo "platform=linux/$architecture"
    echo "chirpstack=4.20.2"
    for target in api web; do
        echo "image.$target=bytecraft-$target:$version $(docker image inspect --format '{{.Id}}' "bytecraft-$target:$version")"
    done
} > "$output/manifest-linux-$architecture.txt"
(cd "$output" && sha256sum "$(basename "$archive")" > "$(basename "$archive").sha256")
echo "Built bytecraft-api:$version and bytecraft-web:$version; artifacts in $output"
