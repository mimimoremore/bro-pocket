# Main release — 2026-12-23

- Save-and-refresh is a collapsed text section below the device. It checkpoints before navigation and blocks refresh during active games, pending rewards, restore and storage errors. Version checks only notify; they never automatically refresh.
- Mood rules: while awake, happiness naturally decreases by 1 per 8 minutes; mini-games add 10 and protect for 15 minutes; ordinary equipment workouts add 20 and protect for 30 minutes. Protection extends to the later expiry rather than stacking. Night 22:00–07:00 local time and Nap pause natural decay. Two awake hours without petting add a separate 1-point reduction.
- Shake Milk lasts 12 seconds. Existing five-cup gift target, coin rewards and inventory caps remain unchanged.
- MTR additionally rolls a 20% chance to unlock one still-locked food (Egg or Indomie, uniformly). The fifth eligible MTR round since the last food unlock is guaranteed. Existing collectibles, gear, coins and Steroid rewards are not replaced. Unlocks enable Shop purchases; they do not grant food quantities.
- Original Main save namespace, device identity and backup format are retained. TEST saves and preview shortcuts are not migrated.
- The original 21-food inventory remains an 84-byte record. New quantities and food unlock progress use separate records so an old client can still read the original inventory.

## Updating while playing

Publishing does not forcibly reload an already-open game. Finish games and rewards and close other game windows. In Refresh, choose 備份並更新 to request a Main JSON download. Verify the file yourself, then select 已備份，重新整理. Cancel to stay on the page. Download a fresh backup if you play more before updating.

A storage notification alone no longer freezes the game. If the actual Main save differs, this window stops saving and disables import and refresh. Stop playing, use 存檔 / 備份 to export the current stored data without checkpointing stale progress, and reopen the game.

Already-running legacy clients cannot be retroactively locked. Do not play old and new versions concurrently: legacy tabs can still overwrite shared progress from stale memory. The new guard reduces this risk; it does not make old clients multi-tab safe.

## Recovery

Keep a pre-update backup. Do not automatically clear browser data, import TEST data or replace a player's save with a repository fixture. Restore a Main backup only deliberately, with other game tabs closed. Release artifacts from the prior Main commit are retained in the Git history; source/build verification and the legacy asset fixture remain in the isolated candidate workspace. A rollback also changes mood semantics, so prefer a tested forward fix and preserve newer backups before any rollback.
