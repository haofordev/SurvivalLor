# SurvivalLor — World Streaming and Performance Optimization

## Objective

Optimize the existing SurvivalLor game to support a significantly larger multiplayer fantasy world without sacrificing FPS, loading speed, memory usage or server performance.

The world is expanding to include multiple civilizations, cities, underground kingdoms, underwater regions, tree cities, divine realms, NPCs, monsters and persistent player housing.

We need to move away from rendering and processing the entire world continuously.

**Core principle: Only render what the player can see, only simulate what is necessary, and only load what is relevant.**

## 1. Inspect the existing architecture

Before implementing:

- Analyze the current rendering engine and game loop.
- Identify rendering, CPU, GPU, memory and networking bottlenecks.
- Inspect terrain, building, NPC, monster and resource rendering.
- Inspect collision detection, pathfinding and entity updates.
- Identify unnecessary full-world scans.
- Identify assets and objects that remain loaded unnecessarily.
- Establish a performance baseline before making changes.

Use the existing technology stack where possible. Do not unnecessarily rewrite the entire game.

## 2. Camera viewport culling

Implement viewport-based rendering.

Only render objects that intersect the current camera viewport, including a configurable safety margin.

Apply culling to:

- Terrain tiles
- Buildings
- Trees and vegetation
- NPCs
- Monsters
- Players
- Animals
- Resource nodes
- Dropped items
- Projectiles
- Particles
- Shadows
- Environmental effects
- Floating names and interaction indicators

### Requirements

- Objects outside the viewport must not generate unnecessary draw calls.
- Account for camera zoom and movement.
- Support the isometric projection.
- Use actual sprite bounds rather than only the object's tile position.
- Tall buildings, trees and oversized monsters must not disappear while part of their sprite remains visible.
- Include a configurable off-screen padding to prevent visible pop-in.
- Do not destroy persistent entities when they leave the viewport.

## 3. Chunk-based world streaming

Divide large regions into smaller, independently managed chunks.

Suggested initial chunk size: **32 × 32 tiles**, configurable after profiling.

### Chunk lifecycle

- Unloaded
- Loading
- Preloaded
- Active
- Cached
- Unloading

### Requirements

- Load chunks around the player.
- Preload neighboring chunks before the player reaches them.
- Prioritize chunks in the player's movement direction.
- Unload distant chunks.
- Cache recently visited chunks using a bounded cache.
- Load terrain and assets asynchronously.
- Avoid blocking the main game loop.
- Prevent duplicate chunk requests.
- Cancel unnecessary loading requests when the player changes regions.
- Support teleportation and rapid movement.

The client must never load the entire world into memory.

## 4. Spatial partitioning

Implement a spatial indexing system using a uniform spatial grid or another appropriate structure.

Do not scan every entity in the world to find nearby objects.

Use spatial queries for:

- Nearby NPCs
- Monster detection
- Player interactions
- Collision detection
- Resource gathering
- Combat targeting
- Area-of-effect skills
- Building placement
- Loot collection
- Multiplayer synchronization

Provide reusable query functions such as:

```ts
getEntitiesInRadius()
getEntitiesInBounds()
getNearbyPlayers()
getNearbyMonsters()
getNearbyNPCs()
getNearbyInteractables()
getVisibleEntities()
```

The spatial index must update correctly when entities move, spawn, despawn or change regions.

## 5. Distance-based entity activation

Introduce an entity activation system.

| State | Behavior |
|---|---|
| Visible | Render and update normally |
| Nearby | Active simulation and interactions |
| Distant | Reduced simulation frequency |
| Dormant | Minimal event-based processing |
| Unloaded | No client-side processing |

### Monsters

- Activate when players approach.
- Run combat AI only when necessary.
- Avoid unnecessary target searches.
- Avoid continuous pathfinding.
- Return to a dormant state when no relevant players remain.
- Preserve combat, death and respawn state correctly.

### NPCs

- Activate detailed behavior when players approach.
- Use simplified schedules when distant.
- Avoid continuously calculating paths across the entire world.
- Resolve NPC locations from schedules when appropriate.
- Preserve dialogue, quests and relationship progress.

Use configurable activation and deactivation distances.

Implement hysteresis so entities do not repeatedly activate and deactivate at the boundary.

## 6. Level of Detail (LOD)

Implement distance-based rendering quality.

### Near objects

- Full-resolution sprites
- Full animations
- Detailed shadows
- Visual effects
- Interaction indicators

### Medium-distance objects

- Reduced animation frequency
- Simplified shadows
- Reduced particle effects
- Simplified visual details

### Far objects

- Simplified sprites or representations
- No unnecessary animations
- No decorative particles
- No unnecessary floating labels

### Off-screen objects

- No rendering
- No client-side animation updates

LOD must never hide important combat information or change gameplay mechanics.

## 7. Static and dynamic rendering

Separate static and dynamic world elements.

### Static elements

- Terrain
- Roads
- Cliffs
- Mountains
- Rivers
- Buildings
- Decorative vegetation

### Dynamic elements

- Players
- NPCs
- Monsters
- Animals
- Projectiles
- Particles
- Interactive objects

Cache static terrain and building layers where supported by the rendering engine.

Use:

- Sprite batching
- Texture atlases
- Cached render layers
- Object pooling
- Dirty flags
- Incremental updates

Avoid rebuilding unchanged terrain and buildings every frame.

Maintain correct isometric depth sorting, including tall objects and moving characters behind buildings.

## 8. Interior streaming

Integrate optimization with the house and building interior system.

### Outside buildings

- Render only the building exterior.
- Do not render interior furniture.
- Do not render NPCs inside closed buildings.
- Do not load unnecessary interior assets.

### Entering buildings

- Load the relevant interior.
- Load its furniture and interactive objects.
- Load NPCs currently inside.
- Load only the required rooms or floors.

### Exiting buildings

- Release unused interior rendering resources.
- Cache recently visited interiors when appropriate.
- Preserve all furniture, storage and crafting stations.

Support multiple players occupying the same building.

Never unload an active interior while players are inside.

## 9. Multi-region and multi-layer optimization

The world will eventually contain:

- Human cities
- Elven tree cities
- Goblin underground cities
- Dwarven kingdoms
- Dragon mountains
- Slime regions
- Vampire territories
- Skeleton kingdoms
- Succubus civilizations
- Lamia temples
- Atlantis
- Divine realms
- Floating islands
- Dungeons

Each region and world layer must be independently loadable.

The player should not load underwater terrain while exploring a forest.

The player should not simulate underground cities while exploring the surface.

Use separate region and instance identifiers for spatial queries, rendering and networking.

## 10. Multiplayer Area of Interest (AOI)

Implement server-side Area of Interest management.

The server should only send relevant world information to each player.

### Requirements

- Subscribe players to nearby chunks or spatial cells.
- Send nearby entity spawn and despawn events.
- Synchronize relevant entity changes.
- Use delta-based updates where appropriate.
- Reduce update frequency for distant entities.
- Avoid broadcasting every world event to every connected player.
- Handle region transitions and reconnects.
- Maintain server-authoritative gameplay.

The server must consider all nearby players before deactivating an entity.

An entity must not become dormant simply because one player moves away while another remains nearby.

## 11. Simulation optimization

Separate rendering frequency from simulation frequency.

Different systems should have independent update schedules.

Examples:

| System | Suggested behavior |
|---|---|
| Player input | Every frame |
| Visible animations | Frame-based |
| Nearby combat | Fixed simulation tick |
| Nearby NPC AI | Periodic updates |
| Distant NPC schedules | Event-based |
| Resource respawning | Timer-based |
| Monster respawning | Timer-based |
| Weather | Regional updates |
| World events | Server-side scheduled events |

Use configurable update intervals.

Do not execute expensive logic every frame when it is unnecessary.

Preserve correct gameplay timing even when an entity is dormant.

## 12. Memory and asset management

Implement controlled asset loading and unloading.

- Load assets on demand.
- Reuse shared textures and sprites.
- Prevent duplicate texture loading.
- Release unused rendering resources.
- Limit chunk and asset caches.
- Use object pooling for temporary effects.
- Avoid unnecessary object allocations inside the game loop.
- Prevent memory leaks during repeated region transitions.
- Dispose of resources safely when no longer referenced.

Unloading a visual object must never delete its persistent world data.

## 13. UI optimization

The current interface already occupies too much gameplay space.

Optimize UI updates alongside world rendering.

- Update UI only when relevant values change.
- Avoid unnecessary component re-renders.
- Hide distant NPC names.
- Hide distant interaction prompts.
- Hide unnecessary building labels.
- Show interaction information only when nearby.
- Avoid updating the minimap every frame.
- Reduce unnecessary HUD animations.
- Hide irrelevant HUD elements during dialogue and interior interactions.

Keep the main gameplay area clean and unobstructed.

## 14. Performance debugging tools

Add a developer-only performance overlay.

Display:

- FPS
- Frame time
- Rendering time
- Simulation time
- Draw calls
- Visible entities
- Culled entities
- Active entities
- Dormant entities
- Loaded chunks
- Cached chunks
- Memory usage where supported
- Network bandwidth
- Server tick time
- Pathfinding time

Add optional debug visualization for:

- Chunk boundaries
- Spatial grid cells
- Camera viewport
- Entity activation radius
- Monster aggro radius
- Collision boundaries
- Loaded and unloaded chunks

Debug tools must be disabled by default in production.

## 15. Configuration

Create centralized configuration for optimization settings.

Include configurable values for:

- Chunk size
- Chunk preload distance
- Chunk unload distance
- Viewport padding
- Entity activation distance
- Entity deactivation distance
- AI update intervals
- Maximum cached chunks
- Maximum cached assets
- Network synchronization distance
- Network update frequency
- LOD thresholds

Avoid scattering hardcoded optimization values throughout the codebase.

## 16. Persistence and gameplay safety

Performance optimization must not introduce gameplay bugs.

Ensure:

- Unloading chunks does not delete buildings.
- Unloading entities does not reset their state.
- Monster respawn timers remain correct.
- NPC schedules remain correct.
- Dropped items retain their intended lifetime.
- Crafting continues according to existing rules.
- Player housing remains persistent.
- Inventory items cannot disappear or duplicate.
- Dungeon completion remains permanent where required.
- Blood moon events continue correctly.
- Players cannot bypass combat or collisions through unloading.

Separate persistent world state from temporary rendering state.

## 17. Implementation phases

### Phase 1 — Profiling and rendering

- Establish performance baseline.
- Implement viewport culling.
- Optimize static rendering.
- Reduce unnecessary draw calls.

### Phase 2 — Spatial indexing

- Implement spatial grid.
- Replace full-world entity scans.
- Optimize collision and interaction queries.

### Phase 3 — World streaming

- Implement chunk loading and unloading.
- Add asynchronous preloading.
- Implement bounded caching.

### Phase 4 — Entity simulation

- Implement activation states.
- Optimize NPC and monster AI.
- Introduce distance-based update frequencies.

### Phase 5 — Interior and region streaming

- Support independent building interiors.
- Support underground and underwater regions.
- Support multiple world layers.

### Phase 6 — Multiplayer optimization

- Implement Area of Interest.
- Optimize network synchronization.
- Reduce unnecessary server broadcasts.

### Phase 7 — Final optimization

- Implement LOD.
- Optimize asset management.
- Add performance debugging tools.
- Perform stress testing.

## 18. Performance testing

Test the game under the following scenarios:

- Empty wilderness.
- Dense forest.
- Large city.
- City with hundreds of NPCs.
- Large monster population.
- Multiple players in the same city.
- Multiple players in different regions.
- Repeated house entry and exit.
- Rapid movement across chunk boundaries.
- Teleportation between regions.
- Underwater exploration.
- Underground exploration.
- Long multiplayer sessions.

Measure performance before and after optimization.

### Target

- Aim for stable 60 FPS on the target hardware.
- Minimize frame-time spikes.
- Avoid visible terrain pop-in.
- Avoid excessive memory growth.
- Avoid blocking loading screens where possible.
- Maintain responsive combat and movement.

Report actual measured results rather than claiming improvements without benchmarks.

## 19. Acceptance criteria

- Only visible world objects are rendered.
- Distant entities do not consume unnecessary CPU resources.
- World chunks load and unload automatically.
- Large regions can be explored without loading the entire world.
- NPCs and monsters activate when relevant players approach.
- Interiors load only when needed.
- Multiplayer synchronization is limited to relevant entities.
- Persistent world data remains intact.
- Existing gameplay mechanics continue working.
- Performance improves measurably compared with the original implementation.

## 20. Final instructions

- Inspect the existing repository before implementing.
- Reuse existing systems where appropriate.
- Do not remove gameplay features to improve performance.
- Do not replace the existing art style.
- Do not reset player progress or delete saved data.
- Avoid unnecessary architectural complexity.
- Implement and test changes incrementally.
- Document the new architecture and configuration.
- Provide a final summary of changed files, benchmarks and remaining bottlenecks.

**The goal is to build a scalable world-streaming foundation before adding more races, cities, regions and gameplay systems.**
