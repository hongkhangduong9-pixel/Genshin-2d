# Pacing Audit — Target 20 Minutes per Act

This is a pacing target audit, not a measured playthrough report. No browser/mobile session was run for this data task, and the Agent_B work scope excludes runtime code changes. Timing ranges below follow the master prompt’s activity split and assume the player follows quest markers, uses available fast travel where appropriate, and does not clear every optional chest.

| Act | Prompt allocation | Target | Authored objective steps | Target activity budget |
|---|---|---:|---:|---|
| Prologue Act I | 4 + 4 + 4 + 8 minutes | 20 min | 14 | Shore/statue/tutorial 4; forest/camp 4; city/glider 4; three temples 8 |
| Prologue Act II | 4 + 5 + 4 + 7 minutes | 20 min | 26 | Setup/trace/Eye 4; stealth/escape/meeting 5; hideout/repair 4; tears/cleansing/reunion 7 |
| Prologue Act III | 4 + 6 + 6 + 4 minutes | 20 min | 14 | Windwail/ambush 4; tower/actuators 6; Dvalin fight 6; return/ending 4 |
| Chapter I Act I | 5 + 11 + 4 minutes | 20 min | 28 | Rite/Qingyun 5; Wangshu/Hulao/Aocang investigations 11; report/exploration 4 |
| Chapter I Act II | 4 + 4 + 4 + 3 + 5 minutes | 20 min | 21 | Bank/Wangsheng/Jade 4; perfume errands 4; teapot/Bell 4; workers 3; Qiqi/Ballista/dinner 5 |
| Chapter I Act III | 4 + 4 + 5 + 4 + 3 minutes | 20 min | 24 | Floating Palace/Equilibrium 4; Glaze Lily 4; Childe 5; Osial 4; farewell 3 |
| **Total** |  | **120 min** | **127** | **Target only; not timed** |

## QA findings

- Static validator result: schema, links, maps, objective targets, recipe outputs, dialogue links, flags, start-zone reachability, tile-catalog mappings, and actual atlas frame names pass.
- World data currently contains 32 connected zones, 147 props, 47 chests, 23 Waypoints, 42 NPCs, 18 enemy definitions and seven recipes. Optional exploration is present, but the count is not evidence that a 20-minute playthrough is balanced.
- `QuestEngine` now scales the EXP from each story step against the next Adventure Rank gate. The validator mirrors that calculation from a fresh AR 1 save with no optional EXP and confirms the mandatory story reaches AR 10, 18, 23, 25 and 28 before their acts open. Optional exploration EXP can shorten that route; a timed playthrough is still needed to confirm the intended pacing.
- The prompt’s required AR values remain unchanged. `F9` still toggles the gate bypass for debugging and is not used by the fresh-save progression check.
- Chapter II and Chapter IV have the longest step counts. Multiple talk steps are brief beats, while travel/domain/boss steps take longer. Timed playtesting should measure the full chapter and then adjust activity pacing without skipping listed canon beats.
- The escaped Cathedral objective uses exactly 50 seconds. The Lyre stealth objective has a six-second quiet-at-target hold; the complete route, guard visibility, distraction and reset loop remain runtime behavior and were not timed here.

## What remains unmeasured

No real gameplay stopwatch result, mobile touch-control run, boss completion time, fail/retry count, optional-reward effect, or player comprehension result is claimed. The AR result above is a deterministic fresh-save simulation of the runtime reward logic, not a measured playthrough.
