# Combat System Rework — Separate Action Combat from Gathering

## Objective

Completely rework the current combat mechanics into a deliberate, responsive action-combat system.

The current attack behavior is too automatic and shares too much interaction with general gameplay inputs. This causes accidental attacks and makes combat feel passive.

We want combat to become a dedicated gameplay system with:

- Manual weapon attacks.
- Directional dodge mechanics.
- Blocking and parrying where appropriate.
- Weapon-specific attack patterns.
- Class-specific combat abilities.
- Enemy attack telegraphs and readable combat feedback.
- Completely separate gathering and resource collection controls.

**Do not treat this as a small input adjustment. Review and redesign the combat architecture where necessary.**

## 1. Inspect the Existing Implementation

Before modifying anything:

- Identify the current player input system.
- Find how Space currently triggers automatic attacks.
- Inspect weapon, tool, gathering, combat, animation and stamina systems.
- Identify how damage, hit detection, enemy AI, attack cooldowns and skills currently work.
- Review the existing class system and weapon data.
- Identify input conflicts between attacking, gathering, interacting, movement and UI.
- Check how multiplayer synchronization handles combat actions.

Reuse existing systems where appropriate. Avoid duplicating combat logic or introducing competing input handlers.

## 2. Separate Combat from Gathering

Combat and gathering must be independent systems.

### Combat

Combat actions should only be triggered by explicit combat inputs.

- Basic weapon attacks.
- Charged or heavy attacks where supported.
- Dodge.
- Block and parry.
- Weapon skills.
- Class abilities.
- Target selection.

### Gathering

Gathering actions should use equipped tools and appropriate resource interactions.

Examples:

- Axe + tree = chop wood.
- Pickaxe + ore deposit = mine resources.
- Gathering tool + plant = harvest.
- Fishing equipment + fishing location = fish.

Requirements:

- Never trigger a weapon attack from a gathering input.
- Never trigger gathering when the player attempts to attack an enemy.
- Do not allow gathering and combat animations to execute simultaneously.
- Do not let resource interactions accidentally consume combat skills.
- Preserve existing gathering progression, resource drops and tool durability systems.

Create a clear action-state architecture so the player cannot accidentally perform incompatible actions.

## 3. Rework Player Combat Inputs

Suggested default keyboard/mouse controls:

| Input | Action |
|---|---|
| Left Mouse Button | Basic weapon attack |
| Space | Directional dodge |
| Right Mouse Button | Block or ranged aiming |
| Q | Weapon skill |
| E | Secondary combat skill |
| 1–4 | Quick combat abilities |
| F | Contextual interaction |
| Movement keys | Movement and dodge direction |

All controls must be configurable.

Remove the current automatic attack behavior associated with Space.

Do not hardcode input handling separately across player, weapon and class scripts. Use a centralized and maintainable input/action mapping.

## 4. Implement Directional Dodge

Implement a responsive dodge system.

Requirements:

- Dodge in the direction of player movement input.
- If no directional input exists, dodge in the facing direction.
- Add dedicated dodge animations and movement.
- Consume stamina.
- Implement a short, carefully balanced invulnerability window.
- Add recovery time after dodging.
- Prevent infinite dodge spam.
- Prevent dodge from being triggered when the player is dead, incapacitated or performing an incompatible action.
- Define whether dodge can cancel specific attacks; do not allow every attack to be canceled automatically.
- Ensure dodge works correctly with isometric movement and camera orientation.

Balance the following independently:

- Dodge distance.
- Dodge duration.
- Invulnerability duration.
- Stamina cost.
- Recovery duration.

Avoid making dodge so powerful that normal enemy attacks become irrelevant.

## 5. Weapon-Specific Combat

Weapons must have distinct combat behavior rather than sharing one generic attack animation.

Initial weapon categories:

- Sword: balanced attacks and combos.
- Axe: slower, heavier attacks and stagger.
- Spear: reach, thrusts and spacing.
- Dagger: fast attacks and mobility.
- Bow: aiming, charging and ranged attacks.
- Staff: magical attacks and casting.

Each weapon should support an appropriate attack pattern, animation, range, damage, stamina cost and recovery time.

Use data-driven weapon definitions where practical.

Implement attack phases:

1. Wind-up.
2. Active hit window.
3. Recovery.

Damage should only be applied during valid active frames.

Prevent attacks from hitting multiple times unintentionally due to collision overlap or repeated frame updates.

## 6. Blocking and Parrying

Implement defensive mechanics for suitable weapons.

- Blocking reduces incoming damage.
- Blocking consumes stamina or creates another appropriate cost.
- Heavy attacks may break through blocking.
- Parrying requires precise timing.
- Successful parries should briefly stagger or interrupt appropriate enemies.
- Failed parries should leave the player vulnerable during recovery.

Do not force every weapon to have identical defensive abilities.

## 7. Class-Specific Combat

Integrate combat abilities with the existing five basic classes.

### Warrior
- Melee combos.
- Heavy attacks.
- Blocking and parrying.
- Stagger and defensive abilities.

### Archer
- Aimed attacks.
- Weak-point damage.
- Traps.
- Mobility and repositioning.

### Mage
- Spell casting.
- Charged spells.
- Elemental damage.
- Elemental interactions.

### Healer
- Healing abilities.
- Defensive barriers.
- Holy damage.
- Support abilities.

### Summoner
- Summon creatures.
- Command summons.
- Manage summon positioning and behavior.
- Use abilities that complement active summons.

Every basic class must have a recognizable combat identity from its earliest progression.

Do not introduce advanced class branches before their basic class mechanics work properly.

## 8. Enemy Combat Improvements

Enemies must participate in readable action combat.

Implement:

- Attack wind-up animations.
- Attack range indicators or readable attack animations.
- Attack execution and recovery.
- Appropriate hit reactions.
- Stagger and interruption rules.
- Different attack patterns based on enemy type.
- Boss-specific attack patterns and phases where appropriate.

Enemies should not deal unavoidable damage without clear visual or behavioral feedback.

Ensure enemy AI does not continuously recalculate expensive decisions every frame.

## 9. Combat Feedback and UI

Improve feedback without covering the gameplay.

Add:

- Clear attack impact effects.
- Appropriate hit sounds.
- Enemy hit reactions.
- Damage feedback.
- Dodge feedback.
- Block and parry feedback.
- Skill cooldown indicators.
- Stamina feedback.

Keep the HUD minimal.

Do not introduce large permanent combat panels. Show relevant cooldowns and status information in a compact format.

## 10. Combat and Animation State Management

Create a reliable state system covering at least:

- Idle.
- Moving.
- Attacking.
- Charging.
- Dodging.
- Blocking.
- Parrying.
- Casting.
- Gathering.
- Interacting.
- Staggered.
- Dead.

Define valid transitions between states.

Prevent incompatible actions from executing simultaneously.

Ensure interrupted actions correctly reset animation events, hitboxes, movement locks and cooldown state.

## 11. Performance and Multiplayer

- Avoid unnecessary per-frame allocations.
- Avoid duplicate hit detection.
- Use efficient collision queries.
- Ensure combat events are synchronized correctly in multiplayer.
- The server must validate authoritative damage, cooldowns, stamina costs and hit results where applicable.
- Prevent clients from independently deciding authoritative damage.
- Avoid broadcasting every combat animation to players outside relevant areas.
- Preserve existing player progression, equipment, skills and save data.

## 12. Testing Requirements

Test at minimum:

1. Attack does not accidentally trigger when pressing Space.
2. Dodge works in all eight movement directions.
3. Dodge works correctly with isometric camera orientation.
4. Dodge stamina consumption and recovery are correct.
5. Attacks apply damage only during active hit frames.
6. Gathering never triggers weapon attacks.
7. Combat never accidentally triggers resource gathering.
8. Blocking and parrying work with supported weapons.
9. Different weapons have distinct attack behavior.
10. All five basic classes can use their intended combat mechanics.
11. Enemy attack telegraphs are readable.
12. Combat state resets correctly after interruption, death and respawn.
13. Multiplayer combat does not duplicate damage or desynchronize health.
14. Existing inventory, equipment, gathering and progression remain intact.

## 13. Implementation Strategy

Implement incrementally:

**Phase 1:** Audit existing input and combat systems. Separate combat and gathering actions.

**Phase 2:** Implement manual attacks and the combat state machine.

**Phase 3:** Implement directional dodge and stamina integration.

**Phase 4:** Implement weapon-specific attacks and hit detection.

**Phase 5:** Implement blocking, parrying and enemy attack telegraphs.

**Phase 6:** Integrate class-specific combat abilities.

**Phase 7:** Improve feedback, multiplayer synchronization and performance.

Test each phase before continuing.

## Final Acceptance Criteria

The result must feel like an intentional action RPG rather than an automatic attack system.

- Combat requires deliberate player input.
- Dodge is responsive and meaningful.
- Gathering is completely independent of combat.
- Weapons have distinct identities.
- Classes have distinct combat mechanics.
- Enemy attacks are readable and avoidable.
- Combat feedback is clear without overwhelming the screen.
- Existing survival, gathering, equipment, progression and multiplayer systems continue working.

Do not reset existing player saves or remove existing features.

Before finishing, provide:
- Summary of architectural changes.
- Files and systems modified.
- New combat controls.
- Implemented mechanics.
- Tests performed and their results.
- Remaining issues or mechanics requiring future work.
