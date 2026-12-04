#!/usr/bin/env bash
# Makes the certificate files the signing tests sign with (docs/specs/035-pdf-documents/signing.md "Certificate
# signatures"): a test CA, "Analytical Engines CA", issues four certificates to Ada Lovelace, each in a .p12 whose
# password is "livedoc". They are test fixtures, made here, trusted by nothing: never a real person's key.
#   signer.p12   valid from 2026 to 2076, for signing
#   expired.p12  valid in 2020 alone
#   future.p12   valid from 2070
#   encipher.p12 valid from 2026 to 2076, its key usage key encipherment alone
# Run from anywhere: bash packages/pdf-documents/scripts/make-test-certificates.sh
set -euo pipefail
out="$(cd "$(dirname "$0")/.." && pwd)/src/testing/certificates"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
cd "$work"
mkdir -p newcerts
: > index.txt
echo 1000 > serial
cat > ca.cnf <<'CNF'
[ca]
default_ca = test
[test]
dir = .
database = ./index.txt
new_certs_dir = ./newcerts
serial = ./serial
default_md = sha256
policy = anything
unique_subject = no
copy_extensions = none
[anything]
commonName = supplied
organizationName = optional
CNF
cat > signing.ext <<'EXT'
basicConstraints = CA:FALSE
keyUsage = critical, digitalSignature, nonRepudiation
EXT
cat > encipher.ext <<'EXT'
basicConstraints = CA:FALSE
keyUsage = critical, keyEncipherment
EXT
openssl req -x509 -newkey rsa:2048 -nodes -keyout ca.key -out ca.crt -days 36500 -sha256 \
  -subj "/CN=Analytical Engines CA/O=Analytical Engines" 2>/dev/null
make() {
  local name=$1 start=$2 end=$3 ext=$4
  openssl req -new -newkey rsa:2048 -nodes -keyout "$name.key" -out "$name.csr" \
    -subj "/CN=Ada Lovelace/O=Analytical Engines" 2>/dev/null
  openssl ca -batch -config ca.cnf -cert ca.crt -keyfile ca.key -in "$name.csr" -out "$name.crt" \
    -startdate "$start" -enddate "$end" -extfile "$ext" -notext 2>/dev/null
  openssl pkcs12 -export -inkey "$name.key" -in "$name.crt" -certfile ca.crt -name "Ada Lovelace" \
    -passout pass:livedoc -out "$out/$name.p12"
}
mkdir -p "$out"
make signer 20260101000000Z 20760101000000Z signing.ext
make expired 20200101000000Z 20201231000000Z signing.ext
make future 20700101000000Z 20800101000000Z signing.ext
make encipher 20260101000000Z 20760101000000Z encipher.ext
echo "made $(ls "$out" | wc -l) certificate files in $out"
