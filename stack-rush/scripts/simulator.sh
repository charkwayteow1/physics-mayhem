#!/bin/bash
# Starts a simulated iPhone and prints its id. Apple's test store does not answer on iOS 26.5 and
# can hang on 26.4 (FB22500243), so another version is used when this Mac has one.
set -eo pipefail
id=$(xcrun simctl list devices available -j | python3 -c "
import json, sys
runtimes = json.load(sys.stdin)['devices']
phones = {r.split('.iOS-')[1]: [d['udid'] for d in runtimes[r] if d['name'].startswith('iPhone')] for r in sorted(runtimes) if '.iOS-' in r}
phones = {v: p for v, p in phones.items() if p}
good = [v for v in phones if v not in ('26-4', '26-5')] or list(phones)
print('iOS versions here:', *phones, '- testing on', good[-1], file=sys.stderr)
print(phones[good[-1]][-1])")
xcrun simctl boot "$id" >&2 || true
xcrun simctl bootstatus "$id" -b | tail -1 >&2
echo "$id"
