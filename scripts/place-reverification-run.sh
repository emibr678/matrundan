#!/usr/bin/env bash
# Kör återverifieringen mot en Worker i små omgångar (#557).
# Kräver GitHub Actions OIDC (id-token: write). Miljövariabler:
#   TARGET_URL  Workerns rotadress
#   AUDIENCE    OIDC-audience för miljön
#   MODE        plan | run | test   (test = plan följt av en liten skarp körning)
#   BUDGET      högst antal ställen (servern begränsar dessutom per dygn)
#   TRIGGER     schedule | manual | test
#   EXPECTED_RELEASE  valfri: exakt release-SHA som målet måste köra
set -euo pipefail

: "${TARGET_URL:?}" "${AUDIENCE:?}" "${MODE:?}" "${BUDGET:?}" "${TRIGGER:?}"
: "${ACTIONS_ID_TOKEN_REQUEST_URL:?OIDC saknas: kräver permissions id-token: write}"
endpoint="${TARGET_URL%/}/api/public/hooks/place-reverification"

oidc_token() {
  curl -fsS --retry 3 --max-time 15 \
    -H "Authorization: bearer ${ACTIONS_ID_TOKEN_REQUEST_TOKEN}" \
    "${ACTIONS_ID_TOKEN_REQUEST_URL}&audience=${AUDIENCE}" | jq -er '.value'
}

hook() {
  local body="$1" token response status
  token="$(oidc_token)"
  echo "::add-mask::${token}" >&2
  response="$(mktemp)"
  status="$(curl -sS --max-time 120 -o "$response" -w '%{http_code}' \
    -X POST "$endpoint" \
    -H "Authorization: Bearer ${token}" \
    -H 'content-type: application/json' \
    --data "$body")"
  if [[ "$status" != 200 ]]; then
    echo "::error::Återverifieringen svarade ${status}: $(head -c 300 "$response")" >&2
    rm -f "$response"
    return 1
  fi
  cat "$response"
  rm -f "$response"
}

summary() { echo "$1" >> "${GITHUB_STEP_SUMMARY:-/dev/null}"; }

# En testkörning mot en förhandsversion får bara gå mot exakt den kod som
# granskas. Vänta en stund på att driftsättningen blir klar, annars avbryt.
if [[ -n "${EXPECTED_RELEASE:-}" ]]; then
  release=""
  for attempt in {1..30}; do
    release="$(curl -fsS --max-time 10 -H 'cache-control: no-cache' "${TARGET_URL%/}/api/health" \
      | jq -r '.release // empty' 2>/dev/null || true)"
    [[ "$release" == "$EXPECTED_RELEASE" ]] && break
    sleep 10
  done
  if [[ "$release" != "$EXPECTED_RELEASE" ]]; then
    echo "::error::Målet kör ${release:-okänd version}, förväntade ${EXPECTED_RELEASE}." >&2
    exit 1
  fi
  summary "Målet kör förväntad version ${EXPECTED_RELEASE}."
fi

plan="$(hook "$(jq -nc --argjson limit "$BUDGET" '{action:"plan",limit:$limit}')")"
due="$(jq -r '.plan.items | length' <<<"$plan")"
remaining="$(jq -r '.plan.remainingToday' <<<"$plan")"
summary "Plan för ${TARGET_URL}: ${due} ställen att kontrollera, ${remaining} anrop kvar i dag."
jq -c '.plan.items | group_by(.reason) | map({reason: .[0].reason, count: length})' <<<"$plan"

if [[ "$MODE" == plan ]]; then
  summary "Torrkörning: inga leverantörsanrop och inga skrivningar."
  exit 0
fi
if [[ "$due" == 0 ]]; then
  summary "Inget att kontrollera."
  exit 0
fi

run_id="$(hook "$(jq -nc --arg trigger "$TRIGGER" --argjson budget "$BUDGET" \
  '{action:"start",trigger:$trigger,budget:$budget}')" | jq -er '.runId')"
finish() {
  local status=$? result checked failed
  result="$(hook "$(jq -nc --arg id "$run_id" '{action:"finish",runId:$id}')" || true)"
  if [[ -z "$result" ]]; then
    echo "::error::Körningen kunde inte avslutas." >&2
    exit 1
  fi
  summary "Resultat: $(jq -c '.summary' <<<"$result")"
  checked="$(jq -r '.summary.checked // 0' <<<"$result")"
  failed="$(jq -r '.summary.failed // 0' <<<"$result")"
  # "Förbättrade" räknar ställen, inte fält.
  # En körning där inget ställe, eller de flesta, inte kunde kontrolleras är ett
  # fel, inte ett lugnt utfall. Enstaka fel ger en varning.
  if (( failed > 0 && checked == 0 )); then
    echo "::error::Inget ställe kunde kontrolleras (${failed} misslyckades)." >&2
    exit 1
  fi
  if (( failed * 2 > failed + checked )); then
    echo "::error::De flesta ställen kunde inte kontrolleras (${failed} av $((failed + checked)))." >&2
    exit 1
  fi
  if (( failed > 0 )); then
    echo "::warning::${failed} ställen kunde inte kontrolleras." >&2
  fi
  exit "$status"
}
trap finish EXIT

max_batches=$(( (BUDGET + 9) / 10 + 1 ))
for (( batch = 1; batch <= max_batches; batch++ )); do
  result="$(hook "$(jq -nc --arg id "$run_id" '{action:"batch",runId:$id}')")"
  echo "Omgång ${batch}: $(jq -c '{claimed, outcomes, failures, idVariants}' <<<"$result")"
  [[ "$(jq -r '.done' <<<"$result")" == true ]] && break
done
