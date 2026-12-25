# Character Visual Rework, Modular Fashion System, NPC Diversity and Mage Skill VFX

## Objective

Rework the visual character system of the existing Survival RPG.

The current environment and background are acceptable, but character designs are too rough, repetitive and lack individual identity.

We want a more polished fantasy RPG visual style that supports:

- Unique character designs for every race.
- High-quality and recognizable character silhouettes.
- Modular character customization.
- Future fashion and cosmetic systems.
- Visible equipment and armor.
- More diverse NPC appearances.
- High-quality Mage spell visual effects.
- Consistent isometric rendering.
- Good performance in multiplayer.

Do not unnecessarily redesign the existing background or terrain.

## 1. Audit the Existing Implementation

Before making changes, inspect:

- Current character rendering architecture.
- Character creation and race selection.
- Player and NPC sprite assets.
- Animation systems.
- Equipment rendering.
- Character customization.
- Mage skills and projectile logic.
- Damage and skill execution.
- Existing asset loading and caching.
- Multiplayer character synchronization.

Identify why characters look repetitive and why Mage projectiles are not visible.

Determine whether Mage skills have missing assets, incorrect rendering, missing events, incorrect coordinates, premature destruction or other implementation issues.

Do not assume the root cause without inspecting the code.

## 2. Rework Race Visual Identity

Every race must have a distinct visual identity.

### Human
- Medieval fantasy adventurer appearance.
- Layered clothing.
- Leather equipment.
- Multiple hairstyles and fashion styles.

### Elf
- Elegant proportions.
- Pointed ears.
- Nature-inspired clothing.
- Decorative embroidery.
- Forest-themed accessories.

### Dwarf
- Short, sturdy body proportions.
- Distinctive facial features.
- Heavy boots and metal accessories.
- Crafting and blacksmith-inspired fashion.

### Fairy
- Distinctive wings.
- Magical accessories.
- Nature-inspired clothing.
- Magical particles and subtle floating effects.

### Slime
- Semi-transparent or fluid body features.
- Visible magical core.
- Unique hair and body materials.
- Slime-specific accessories.

### Dragonkin
- Horns.
- Scales.
- Tail.
- Draconic facial features.
- Elemental markings and armor.

### Undead
- Spectral eyes.
- Ancient clothing.
- Ghostly visual details.
- Unique skeletal or undead features.

### Vampire
- Gothic fashion.
- Noble clothing.
- Elegant coats and capes.
- Crimson and dark color palettes.

### Demon
- Distinctive horns.
- Wings or tails where appropriate.
- Magical markings.
- Dark fantasy fashion.

### Lamia
- Serpent lower body.
- Distinctive scale patterns.
- Ancient jewelry.
- Desert and temple-inspired clothing.

### Atlantean
- Aquatic features.
- Fins and aquatic accessories.
- Coral and pearl details.
- Bioluminescent patterns.

Do not simply recolor the same human sprite for every race.

Each race must be recognizable through its silhouette, proportions, clothing and unique features.

## 3. Modular Character Rendering Architecture

Build a modular character appearance system.

Separate character appearance into layers:

1. Base body.
2. Skin color.
3. Face and eyes.
4. Hair.
5. Race-specific features.
6. Inner clothing.
7. Armor.
8. Cosmetic outfit.
9. Weapons.
10. Accessories.
11. Back accessories.
12. Visual effects.

Support correct layer ordering for different directions and animations.

Prevent clipping between hair, helmets, horns, wings, tails, armor and weapons.

Use a data-driven appearance definition system rather than hardcoding every combination.

Maintain compatibility with the existing isometric camera and character movement.

## 4. Future Fashion and Cosmetic System

Prepare the architecture for a future cosmetic system.

Separate:

- Gameplay equipment.
- Visual equipment appearance.
- Cosmetic overrides.

Example:

A player equips legendary heavy armor for its defensive statistics but chooses to display a noble outfit.

The player must retain the legendary armor statistics while displaying the cosmetic outfit.

Support future cosmetic categories:

- Full outfits.
- Headwear.
- Hairstyles.
- Hair colors.
- Gloves.
- Boots.
- Cloaks.
- Back accessories.
- Weapon skins.
- Wings.
- Jewelry.
- Auras.
- Seasonal costumes.

Allow players to toggle cosmetic visibility.

Support race-specific compatibility rules and appropriate fallback appearances.

Do not implement monetization unless explicitly requested.

## 5. Character Creation Improvements

Improve the character creation interface.

Include:

- Large character preview.
- Race selection.
- Male/female appearance options.
- Skin colors.
- Hairstyles.
- Hair colors.
- Eye colors.
- Facial variations.
- Race-specific features.
- Outfit previews.
- Character rotation or directional preview where supported.

Show race-specific features only when applicable.

For example:

- Dragonkin: horn, scale and tail variations.
- Elf: ear and nature accessory variations.
- Vampire: eye and noble fashion variations.
- Lamia: scale and tail pattern variations.
- Atlantean: fin and aquatic marking variations.

Keep the interface clean and avoid overwhelming the player.

## 6. NPC Appearance Diversity

Rework NPC appearance generation.

Separate important story NPCs from generic citizens.

### Important NPCs

Provide unique handcrafted visual identities.

Each important NPC should have:

- Unique appearance ID.
- Distinct hairstyle.
- Distinct clothing.
- Profession-specific equipment.
- Unique color palette.
- Dialogue portrait.
- Facial expressions.
- Race-specific features.

### Generic NPCs

Generate appearances using controlled modular combinations.

Avoid identical NPCs standing next to each other.

Generate consistent appearances using persistent seeds or stored appearance definitions.

NPC appearances must remain stable after:

- Server restart.
- Player reconnect.
- Region unloading.
- Entering and exiting buildings.
- World reload.

Support profession-specific clothing for:

- Blacksmiths.
- Merchants.
- Healers.
- Farmers.
- Fishermen.
- Guards.
- Mages.
- Adventurers.
- Alchemists.
- Nobles.
- Innkeepers.

## 7. NPC Dialogue Portraits

Maintain the premium 2D anime-inspired portrait direction.

Important NPCs should have consistent portraits matching their world sprites.

Support expressions such as:

- Neutral.
- Happy.
- Angry.
- Sad.
- Surprised.
- Shy.
- Embarrassed.
- Worried.
- Confident.

Switch expressions based on dialogue context.

Do not generate a completely different character identity for each expression.

Keep romanceable NPCs clearly adult.

Do not introduce Live2D or complex cinematic systems in this phase.

## 8. Mage Skill Visual Effects Rework

Currently, Mage attacks appear to have missing or insufficient visual feedback.

Investigate and fix the complete spell rendering pipeline.

Every offensive spell must have visible visual feedback.

Implement appropriate stages:

1. Casting animation.
2. Spell activation.
3. Projectile creation where applicable.
4. Projectile movement.
5. Elemental trail.
6. Impact effect.
7. Damage feedback.
8. Status effect visualization.

Spell damage and visual impact timing must remain synchronized.

Do not apply projectile damage before the projectile reaches its valid impact location, unless the spell is explicitly designed as an instant-hit ability.

### Fire Magic

- Fireball projectile.
- Flame particles.
- Fire trail.
- Explosion on impact.
- Burning status effect.

### Ice Magic

- Visible ice projectiles.
- Frost particles.
- Ice impact.
- Frozen or slowed enemy effects.

### Lightning Magic

- Lightning arcs.
- Electrical sparks.
- Lightning strike effect.
- Shock status effect.

### Arcane Magic

- Magical circles.
- Energy projectiles.
- Arcane trails.
- Energy bursts.
- Magical barriers.

Each elemental category must have a recognizable visual identity.

## 9. Skill VFX Architecture

Create a reusable, data-driven VFX system.

Skill definitions should reference visual effects instead of hardcoding rendering logic inside each skill.

Support:

- Cast effects.
- Projectile effects.
- Projectile trails.
- Impact effects.
- Area-of-effect indicators.
- Persistent ground effects.
- Buff and debuff effects.
- Effect duration.
- Animation timing.
- Sound effects.
- Effect cleanup.

Allow future classes to reuse the same VFX infrastructure.

For example:

- Warrior sword slash.
- Archer arrow trail.
- Healer healing aura.
- Summoner summoning circle.
- Mage fireball.

Ensure all effects use correct world coordinates, isometric projection and depth sorting.

## 10. Combat Integration

Integrate visual effects with the existing combat rework.

Combat must remain separate from gathering.

Mage skills should only activate through valid combat inputs.

Ensure:

- Correct skill cooldown.
- Correct mana or stamina consumption.
- Correct casting state.
- Correct projectile direction.
- Correct target position.
- Correct hit detection.
- Correct damage timing.
- Correct effect cleanup.
- No duplicate damage.

Casting should be interrupted correctly when required by the combat rules.

Do not create visual projectiles that continue indefinitely after hitting a target.

## 11. Performance Optimization

The new visual system must support a large multiplayer world.

Use:

- Sprite atlases where appropriate.
- Asset caching.
- Object pooling for projectiles and particles.
- Viewport culling.
- Distance-based visual effect quality.
- Chunk-based asset loading.
- Limited particle counts.
- Efficient animation updates.

Do not render character sprites or spell effects outside the relevant camera area.

Do not load every cosmetic asset for every race at game startup.

Provide configurable visual quality settings.

Combat-critical indicators must remain visible even at lower quality settings.

## 12. Multiplayer Synchronization

Synchronize character appearance and equipment correctly.

Other players should see:

- Selected race.
- Character customization.
- Equipped armor appearance.
- Cosmetic outfits.
- Weapons.
- Relevant spell effects.

Synchronize skill events without unnecessarily broadcasting visual particles individually.

The server remains authoritative for gameplay damage, cooldowns and combat outcomes.

## 13. Save Data Compatibility

Preserve existing:

- Player accounts.
- Character progression.
- Race selection.
- Equipment.
- Inventory.
- Skills.
- NPC relationships.
- Buildings.
- World state.

Add safe migration or default appearance mappings for existing characters.

Never delete existing saves to implement the new appearance system.

## 14. Asset Production Requirements

Establish a consistent visual style guide.

Define:

- Character proportions.
- Sprite resolution.
- Color palettes.
- Lighting direction.
- Outline thickness.
- Animation frame dimensions.
- Sprite anchor positions.
- Equipment attachment points.
- Directional animation requirements.
- Cosmetic compatibility rules.

All assets must match the existing world perspective.

Do not use mismatched placeholder assets as final production artwork.

If production-quality artwork is unavailable, clearly document the missing assets and create a structured asset production list.

Do not claim that temporary procedural graphics are finished character artwork.

## 15. Testing

Test at minimum:

- All races have distinct visual identities.
- Character customization persists.
- Equipment appears correctly.
- Cosmetic overrides do not change equipment statistics.
- Clothing layers render correctly in every direction.
- Race features do not disappear when equipping armor.
- NPCs retain their appearance after restarting.
- NPC professions are visually distinguishable.
- Mage projectiles are visible.
- Mage impacts occur at the correct location.
- Spell damage matches visual timing.
- Spell effects disappear correctly.
- Multiple simultaneous spells do not cause performance problems.
- Multiplayer players see correct appearances and skill effects.
- Existing saves remain compatible.

## 16. Implementation Phases

### Phase 1
Audit existing assets and fix missing Mage skill effects.

### Phase 2
Build modular character rendering and appearance definitions.

### Phase 3
Create unique race designs and improved character creation.

### Phase 4
Implement equipment appearance and cosmetic override architecture.

### Phase 5
Improve NPC diversity and dialogue portrait integration.

### Phase 6
Optimize rendering, asset loading and multiplayer synchronization.

### Phase 7
Test all systems and document remaining art requirements.

## Final Acceptance Criteria

The game should feel like a polished fantasy RPG rather than a prototype using repetitive character sprites.

Characters should be visually recognizable by race, profession, equipment and personal fashion.

The architecture must support future cosmetic expansion without rewriting the entire character renderer.

Mage combat must have visible, satisfying and correctly timed spell effects.

Preserve all existing gameplay systems and player progress.

Before finishing, provide:

- Architecture changes.
- Files modified.
- New asset structure.
- Character customization capabilities.
- Cosmetic system capabilities.
- Mage VFX fixes.
- Tests performed.
- Performance results.
- Missing production art assets.
- Recommended next steps.
