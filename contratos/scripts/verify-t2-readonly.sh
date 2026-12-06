#!/usr/bin/env bash
# Read-only verification of the SCF #45 Tranche 2 pairs on testnet.
# Every call is a simulation (--send=no): it costs nothing and changes nothing.
# Usage: ./scripts/verify-t2-readonly.sh [source-identity]   (any funded testnet identity)
set -u
export NO_COLOR=1
SRC=${1:-instaward-op}
NET=testnet
HERE=$(cd "$(dirname "$0")/.." && pwd)
A_V=$(jq -r .vault "$HERE/result-t2a-testnet.json"); A_L=$(jq -r .loanManager "$HERE/result-t2a-testnet.json")
B_V=$(jq -r .vault "$HERE/result-t2b-testnet.json"); B_L=$(jq -r .loanManager "$HERE/result-t2b-testnet.json")
DF=$(jq -r .defindexVault "$HERE/result-t2b-testnet.json")
ADMIN=$(jq -r .admin "$HERE/result-t2a-testnet.json")
v() { stellar contract invoke --id "$1" --source "$SRC" --network "$NET" --send=no -- "${@:2}" 2>&1 | tail -1; }

echo "== admin account $ADMIN (Horizon): thresholds and signers"
curl -s "https://horizon-testnet.stellar.org/accounts/$ADMIN" | jq -c '{thresholds, signers: [.signers[] | {key, weight}]}'

for pair in "T2-A $A_V $A_L" "T2-B $B_V $B_L"; do
  set -- $pair; echo "== $1  vault $2  loan manager $3"
  for r in Admin Operator Pauser; do echo "vault.get_role($r)      = $(v "$2" get_role --role "\"$r\"")"; done
  for r in Admin Underwriter Pauser; do echo "lm.get_role($r)         = $(v "$3" get_role --role "\"$r\"")"; done
  for f in is_paused pending_upgrade upgrade_delay decimals_offset total_assets total_supply fees_accrued strategy strategy_position buffer pending_strategy; do
    echo "vault.$f = $(v "$2" $f)"
  done
  echo "lm.is_paused = $(v "$3" is_paused)   lm.pending_upgrade = $(v "$3" pending_upgrade)"
done

echo "== DeFindex vault $DF"
echo "fetch_total_managed_funds = $(v "$DF" fetch_total_managed_funds)"
echo "balance(T2-B vault)       = $(v "$DF" balance --id "$B_V")"

echo "== negative cases (simulated: each must FAIL with the error shown)"
echo "execute_upgrade with nothing pending (#105 NoPendingUpgrade): $(v "$A_V" execute_upgrade --new_wasm_hash 0000000000000000000000000000000000000000000000000000000000000000 | grep -o 'Error([A-Za-z]*, #[0-9]*)' | head -1)"
echo "unpause while not paused (#103 NotPaused):                   $(v "$A_V" unpause | grep -o 'Error([A-Za-z]*, #*[A-Za-z0-9]*)' | head -1)"
