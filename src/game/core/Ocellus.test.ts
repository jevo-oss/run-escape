import { existsSync } from "node:fs";

import {
    ARCHIVE_GATES,
    ARCHIVE_HEART_FLOOR,
    ARCHIVE_HEART_MIDDLE,
    ARCHIVE_HEART_SPAWN,
    OCELLUS_ANCHOR,
    OCELLUS_HITPOINTS,
    OCELLUS_START_DISTANCE,
} from "../content/archiveHeart";
import { getCharacter } from "../content/characters";
import { getEnemy } from "../content/enemies";
import { getMap, isCoopMap } from "../content/maps";
import {
    ARCHIVIST_ID,
    ASCENSION_CROSSBOWS,
    ASCENSION_CROSSBOWS_ID,
    OCELLUS_ID,
} from "../content/ocellus";
import { getPlayerStance } from "../content/stances";
import { BossAttackDef, emptyStats } from "../content/types";
import { getWeapon } from "../content/weapons";
import { getCollisionFlags } from "../scaperune/collision";
import { MAP_SQUARE_SIZE, createTileGrid, writeLocs, writeTerrain } from "../scaperune/format";
import {
    ARCHIVE_HEART,
    ARCHIVE_HEART_RECIPE,
    SOLID_LOCS,
    WALK_THROUGH,
    buildArchiveHeart,
} from "../scaperune/maps/archiveHeart";
import { BuildContext } from "../scaperune/recipe";
import { Sim, TICKS_PER_SECOND } from "./Sim";
import { Enemy } from "./entities";
import { createSave, isMapUnlocked } from "./save";
import { SOLID_FLAGS } from "./world/ArenaGrid";
import { makeGrid } from "./world/testGrid";

// Ocellus on the Archive's Heart, as far as it's built (docs/design/ocellus.md, 13: the hero and
// the crossbows, the arena, phase 1 and the Anchor). On the real map, built without the cache as
// its own test does. Each warning's tested as a person meets it: a quarter of a second to react
// (REACT), then the step the design's 7.5 says, at the Archivist's pace, and clear of it.

const sizes = new Map(SOLID_LOCS.map(([id, sizeX, sizeY]) => [id, { sizeX, sizeY }]));
const walkThrough = new Set(WALK_THROUGH);
const emptySquare = (() => {
    const grid = createTileGrid(64, 64);
    return { terrain: writeTerrain(grid, 0, 0), locs: writeLocs(grid, 0, 0) };
})();
const context: BuildContext = {
    maps: { getTerrainData: () => emptySquare.terrain, getLocData: () => emptySquare.locs },
    locs: (id) => ({
        name: String(id),
        ...(sizes.get(id) ?? { sizeX: 1, sizeY: 1 }),
        clipType: walkThrough.has(id) ? 0 : 2,
        blocksProjectile: !walkThrough.has(id),
        drawn: true,
    }),
};

const O = ARCHIVE_HEART.origin;
const ROWS = (() => {
    const { grid } = buildArchiveHeart(context);
    const flags = getCollisionFlags(grid, context.locs);
    const size = ARCHIVE_HEART_RECIPE.squaresX * MAP_SQUARE_SIZE;
    const base = ARCHIVE_HEART_RECIPE.margin * MAP_SQUARE_SIZE;
    const rows: string[] = [];
    for (let row = 0; row < MAP_SQUARE_SIZE; row++) {
        const y = MAP_SQUARE_SIZE - 1 - row;
        let line = "";
        for (let x = 0; x < MAP_SQUARE_SIZE; x++) {
            line += flags[base + x + (base + y) * size] & SOLID_FLAGS ? "#" : ".";
        }
        rows.push(line);
    }
    return rows;
})();

function createSim(seed = 1): Sim {
    const map = getMap(OCELLUS_ID);
    return new Sim({
        grid: makeGrid(ROWS, O.x, O.y),
        mapId: OCELLUS_ID,
        characterId: ARCHIVIST_ID,
        metaStats: emptyStats(),
        seed,
        spawnX: map.spawn.x,
        spawnY: map.spawn.y,
    });
}

function run(sim: Sim, seconds: number, moveX = 0, moveY = 0): void {
    const ticks = Math.round(seconds * TICKS_PER_SECOND);
    for (let i = 0; i < ticks && !sim.runOver; i++) {
        sim.step(moveX, moveY);
    }
}

describe("the map", () => {
    test("is one fight, open from the start and solo, with the Archivist at the crossbows' top", () => {
        const map = getMap(OCELLUS_ID);
        expect(map.fight).toEqual({
            character: ARCHIVIST_ID,
            weaponLevel: 5,
            solo: true,
            ability: OCELLUS_ANCHOR,
        });
        expect(isMapUnlocked(createSave(), OCELLUS_ID)).toBe(true);
        expect(isCoopMap(map)).toBe(false);
        expect(map.waves).toEqual([]);
        expect(map.events).toEqual([
            { at: 0, kind: "finalBoss", enemyId: OCELLUS_ID, hp: OCELLUS_HITPOINTS },
        ]);
        expect(map.spawn).toEqual(ARCHIVE_HEART_SPAWN);
        expect(map.floor).toBe(ARCHIVE_HEART_FLOOR);
        expect(map.hits?.throughArmor).toBe(true);
        expect(getWeapon(ASCENSION_CROSSBOWS_ID).levels).toHaveLength(5);
    });

    test("plays Artifacts of Old, and has Ascension ready for phase 3", () => {
        expect(getMap(OCELLUS_ID).music).toBe("Artifacts of Old");
        expect(existsSync("src/media/music/artifacts_of_old.ogg")).toBe(true);
        expect(existsSync("src/media/music/ascension.ogg")).toBe(true);
    });

    test("names the floor's parts as groups for the fight to act on", () => {
        const sim = createSim();
        const groups = sim.floor!.layout.groups;
        expect(groups.get("heart")).toHaveLength(25);
        for (const name of ["ne", "nw", "se", "sw"]) {
            expect(groups.get(`quadrant_${name}`)!.length).toBeGreaterThan(100);
            expect(groups.get(`island_${name}`)).toHaveLength(49);
        }
        for (const name of ["n", "e", "s", "w"]) {
            expect(groups.get(`seam_${name}`)).toHaveLength(21);
            expect(groups.get(`stones_${name}`)).toHaveLength(12);
        }
        expect(groups.get("bridge")).toHaveLength(27);
        // The gates' mouths are on the floor, the rim's walked to from the start
        for (const gate of ARCHIVE_GATES) {
            expect(sim.grid.isSolid(gate.rim.mouth.x, gate.rim.mouth.y)).toBe(false);
            expect(sim.grid.isSolid(gate.island.mouth.x, gate.island.mouth.y)).toBe(false);
        }
    });
});

describe("the Archivist", () => {
    test("is the fight's alone, in Guthix's vestments, a little faster", () => {
        const archivist = getCharacter(ARCHIVIST_ID);
        expect(archivist.only).toBe(OCELLUS_ID);
        expect(archivist.unlock).toBeUndefined();
        expect(archivist.startingWeapon).toBe(ASCENSION_CROSSBOWS_ID);
        expect(archivist.bonus).toEqual({ moveSpeed: 0.2 });
        expect(createSave().unlockedCharacters).not.toContain(ARCHIVIST_ID);
    });

    test("holds the crossbows as a pair, never offered on a level up", () => {
        const weapon = getWeapon(ASCENSION_CROSSBOWS_ID);
        expect(weapon.pickOnly).toBe(true);
        expect(weapon.levels.every((l) => l.objId === ASCENSION_CROSSBOWS.objId)).toBe(true);
        expect(weapon.levels.every((l) => l.projectileObjId === ASCENSION_CROSSBOWS.boltItem)).toBe(
            true,
        );
        expect(getPlayerStance(ASCENSION_CROSSBOWS.objId)).toMatchObject({
            idle: ASCENSION_CROSSBOWS.ready,
            run: ASCENSION_CROSSBOWS.run,
        });
    });

    test("fires left and right in turn at Ocellus, standing on the Heart", () => {
        const sim = createSim();
        expect(sim.weapons.map((w) => [w.def.id, w.level])).toEqual([[ASCENSION_CROSSBOWS_ID, 5]]);
        const seqs: number[] = [];
        let last = -1;
        for (let i = 0; i < 12 * TICKS_PER_SECOND && seqs.length < 4; i++) {
            sim.player.invulnerable = 100;
            sim.step(0, 0.6);
            if (sim.player.attackStart !== last && sim.player.attackSeq !== -1) {
                last = sim.player.attackStart;
                seqs.push(sim.player.attackSeq);
            }
        }
        const { fireLeft, fireRight } = ASCENSION_CROSSBOWS;
        expect(seqs).toEqual([fireLeft, fireRight, fireLeft, fireRight]);
        const boss = sim.enemies.find((e) => e.def.id === OCELLUS_ID)!;
        expect(boss.hp).toBeLessThan(boss.maxHp);
        // He keeps to the Heart
        expect(
            Math.hypot(boss.x - ARCHIVE_HEART_MIDDLE.x, boss.y - ARCHIVE_HEART_MIDDLE.y),
        ).toBeLessThan(1);
        run(sim, 1);
    });
});

// ---- Phase 1 and the Anchor ----

// A person's reaction, as the design's 7.5 and the bots' REACT take it
const REACT = 0.25;

function ocellus() {
    return getEnemy(OCELLUS_ID);
}

function attackNamed(name: string): BossAttackDef {
    return ocellus().boss!.attacks.find((a) => a.name === name)!;
}

// Through his intro and the seal, with nothing of his going after, nothing of theirs hitting him
function startFight(sim: Sim): Enemy {
    run(sim, ocellus().boss!.intro!.seconds + 0.5);
    const boss = sim.enemies.find((e) => e.def.id === OCELLUS_ID)!;
    quiet(sim, boss);
    sim.weapons.length = 0;
    return boss;
}

function quiet(sim: Sim, boss: Enemy): void {
    boss.attackCooldown = 1e9;
    const state = boss.bossState!;
    state.windup = undefined;
    state.chain = undefined;
    state.follow = undefined;
    state.channelEnd = 0;
    sim.hazards = [];
    sim.enemyProjectiles = [];
}

function place(sim: Sim, x: number, y: number): void {
    const player = sim.player;
    player.x = player.prevX = x;
    player.y = player.prevY = y;
}

function use(sim: Sim, boss: Enemy, name: string): void {
    sim["startBossAttack"](boss, attackNamed(name));
    boss.attackCooldown = 1e9;
}

// Through the rest of what's coming, keeping still, the player's hitpoints before and after
function hitBy(sim: Sim, seconds: number, moveX = 0, moveY = 0): boolean {
    const before = sim.player.hp;
    run(sim, seconds, moveX, moveY);
    return sim.player.hp < before;
}

// The middle of the Heart, and a spot so far from it, by angle (radians from east)
const M = ARCHIVE_HEART_MIDDLE;
const from = (distance: number, angle: number) => ({
    x: M.x + Math.cos(angle) * distance,
    y: M.y + Math.sin(angle) * distance,
});

// The floor's index of the tile a point's on
const tileOf = (sim: Sim, x: number, y: number) => sim.floor!.index(Math.floor(x), Math.floor(y));

describe("Ocellus, phase 1", () => {
    test("four phases by his hitpoints, a full bar each, a pause between", () => {
        const phases = ocellus().boss!.phases!;
        expect(phases.phases.map((p) => p.until)).toEqual([0.72, 0.44, 0.14, undefined]);
        expect(phases.barPerPhase).toBe(true);
        expect(phases.threshold?.seconds).toBe(2.4);
        expect(ocellus().hp).toBe(16000);
    });

    test("the Hooded Figure becomes him on the Heart; the bridge falls behind you, for good", () => {
        const sim = createSim();
        run(sim, 1);
        const boss = sim.enemies.find((e) => e.def.id === OCELLUS_ID)!;
        expect(Math.hypot(boss.x - M.x, boss.y - M.y)).toBeLessThan(0.01);
        expect(boss.attackSeq).toBe(ocellus().boss!.intro!.seq);
        // Held on the platform, south of him, turned to him
        expect(sim.player.y).toBeCloseTo(M.y - OCELLUS_START_DISTANCE, 5);
        run(sim, 2, 0, -1);
        expect(sim.player.y).toBeCloseTo(M.y - OCELLUS_START_DISTANCE, 5);
        const bridge = sim.floor!.layout.groups.get("bridge")!;
        expect(bridge.every((i) => sim.floor!.dropWarnAt[i] === -1)).toBe(true);
        run(sim, ocellus().boss!.intro!.seconds + 4 - 3);
        expect(bridge.every((i) => sim.floor!.isGone(i, sim.tick))).toBe(true);
        // and it's never back, though the rest of the floor comes back in 10 s
        quiet(sim, boss);
        run(sim, 15);
        expect(bridge.every((i) => sim.floor!.isGone(i, sim.tick))).toBe(true);
    });

    test("earth: on where you stood, 1.3 round it; a reaction and a straight step clear it", () => {
        const earth = attackNamed("Earth");
        // To be clear of it from its middle at 4 tiles a second, a reaction first
        const clear = (earth.radius! + 0.35) / 4;
        expect(earth.windup - clear).toBeGreaterThanOrEqual(REACT);
        for (const [react, hit] of [
            [Infinity, true],
            [REACT, false],
        ] as const) {
            const sim = createSim();
            const boss = startFight(sim);
            const spot = from(6, -Math.PI / 2);
            place(sim, spot.x, spot.y);
            use(sim, boss, "Earth");
            const stood = react === Infinity ? earth.windup + 0.2 : react;
            let got = hitBy(sim, stood);
            got = hitBy(sim, earth.windup + 0.2 - Math.min(stood, earth.windup + 0.2), 1, 0) || got;
            expect([react, got]).toEqual([react, hit]);
        }
    });

    test("earth cracks the tile it lands on: it falls 3 s later, and is back 10 s after", () => {
        const sim = createSim();
        const boss = startFight(sim);
        const spot = from(6, -Math.PI / 2);
        place(sim, spot.x, spot.y);
        use(sim, boss, "Earth");
        run(sim, 0.95, 1, 0);
        const i = tileOf(sim, spot.x, spot.y);
        const floor = sim.floor!;
        expect(floor.dropWarnAt[i]).not.toBe(-1);
        expect((floor.dropAt[i] - floor.dropWarnAt[i]) / TICKS_PER_SECOND).toBeCloseTo(3, 1);
        run(sim, 3.1);
        expect(floor.isGone(i, sim.tick)).toBe(true);
        expect(sim.grid.isSolid(Math.floor(spot.x), Math.floor(spot.y))).toBe(true);
        // Coming up 10 s after, in place a moment later
        run(sim, 9.8);
        expect(floor.isGone(i, sim.tick)).toBe(true);
        run(sim, 1.2);
        expect(floor.isGone(i, sim.tick)).toBe(false);
    });

    test("water: fast down where you stood as he began, a push; a reaction and a sidestep clear it", () => {
        const water = attackNamed("Water");
        const clear = (water.radius! + 0.35) / 4;
        expect(water.windup - clear).toBeGreaterThanOrEqual(REACT);
        for (const [react, hit] of [
            [Infinity, true],
            [REACT, false],
        ] as const) {
            const sim = createSim();
            const boss = startFight(sim);
            const spot = from(8, -Math.PI / 2);
            place(sim, spot.x, spot.y);
            use(sim, boss, "Water");
            const stood = react === Infinity ? 2 : react;
            const y = sim.player.y;
            let got = hitBy(sim, stood);
            got = hitBy(sim, Math.max(0, 2 - stood), 1, 0) || got;
            expect([react, got]).toEqual([react, hit]);
            if (hit) {
                // Pushed on, away from him
                expect(y - sim.player.y).toBeGreaterThan(1.2);
            }
        }
    });

    test("Keeper's Step: round the rim from where he was, 6 to 13 tiles from you, turned to you", () => {
        for (const seed of [1, 2, 3]) {
            const sim = createSim(seed);
            const boss = startFight(sim);
            const start = from(10.5, Math.PI / 2);
            boss.x = boss.prevX = start.x;
            boss.y = boss.prevY = start.y;
            const spot = from(4, 0);
            place(sim, spot.x, spot.y);
            use(sim, boss, "Keeper's Step");
            run(sim, 1);
            expect(Math.hypot(boss.x - M.x, boss.y - M.y)).toBeCloseTo(10.5, 0);
            const away = Math.hypot(boss.x - sim.player.x, boss.y - sim.player.y);
            expect(away).toBeGreaterThanOrEqual(6);
            expect(away).toBeLessThanOrEqual(13.5);
            // Well round from the north, where he was
            expect(boss.y - M.y).toBeLessThan(3);
            expect(boss.attackSeq).toBe(attackNamed("Keeper's Step").rim!.arriveSeq);
        }
    });

    test("the Rending Charge: from the Heart down the rose's spokes; between them is safe", () => {
        const charge = attackNamed("Rending Charge");
        // From a spoke's middle off it sideways, after a reaction
        const clear = (charge.ground!.radius + 0.35) / 4;
        expect(charge.windup - clear).toBeGreaterThanOrEqual(REACT);
        for (const [angle, react, hit] of [
            // On the east spoke, staying; stepping off it a reaction in; between two spokes
            [0, Infinity, true],
            [0, REACT, false],
            [Math.PI / 4, Infinity, false],
        ] as const) {
            const sim = createSim();
            const boss = startFight(sim);
            // He steps off the Heart first, to come back to it for the charge
            boss.x = boss.prevX = M.x;
            boss.y = boss.prevY = M.y + 10;
            const spot = from(6, angle);
            place(sim, spot.x, spot.y);
            use(sim, boss, "Rending Charge");
            const windup = boss.bossState!.windup!;
            const seconds = (windup.landTick - sim.tick) / TICKS_PER_SECOND + 0.1;
            // Four strips out from the Heart, shown from the start, east, north, west, south
            expect(sim.hazards.map((h) => [h.x, h.y])).toEqual(Array(4).fill([M.x, M.y]));
            expect(
                sim.hazards.map((h) => Math.round(Math.atan2(h.strip!.dirY, h.strip!.dirX) * 100)),
            ).toEqual([0, 157, 314, -157]);
            const stood = react === Infinity ? seconds : react;
            let got = hitBy(sim, stood);
            got = hitBy(sim, seconds - Math.min(stood, seconds), 0, 1) || got;
            expect([angle, react, got]).toEqual([angle, react, hit]);
            expect(Math.hypot(boss.x - M.x, boss.y - M.y)).toBeLessThan(0.01);
        }
    });

    test("its spokes crack the tiles on them, and drop the ones they cracked before", () => {
        const sim = createSim();
        const boss = startFight(sim);
        place(sim, M.x + 6, M.y + 6);
        const floor = sim.floor!;
        const east = tileOf(sim, M.x + 6, M.y);
        const beside = tileOf(sim, M.x + 6, M.y + 1);
        const heart = tileOf(sim, M.x + 1, M.y);
        use(sim, boss, "Rending Charge");
        run(sim, 2.6);
        expect([floor.cracked[east], floor.cracked[beside], floor.cracked[heart]]).toEqual([
            1, 0, 0,
        ]);
        expect(floor.dropWarnAt[east]).toBe(-1);
        quiet(sim, boss);
        use(sim, boss, "Rending Charge");
        run(sim, 1.4);
        expect(floor.dropWarnAt[east]).not.toBe(-1);
        run(sim, 2);
        expect(floor.isGone(east, sim.tick)).toBe(true);
        // The Heart never goes
        expect(floor.isGone(heart, sim.tick)).toBe(false);
    });

    test("a charge that catches no one leaves him spent, his guard down; one that does, not", () => {
        for (const [angle, open] of [
            [Math.PI / 4, true],
            [0, false],
        ] as const) {
            const sim = createSim();
            const boss = startFight(sim);
            const spot = from(6, angle);
            place(sim, spot.x, spot.y);
            use(sim, boss, "Rending Charge");
            run(sim, 1.4);
            expect([angle, sim.isExposed(boss)]).toEqual([angle, open]);
            if (open) {
                expect(boss.attackSeq).toBe(attackNamed("Rending Charge").missSeq);
                run(sim, 2.1);
                expect(sim.isExposed(boss)).toBe(false);
            }
        }
    });

    test("from 85% a pair, straight then the diagonals 0.6 s later, both shown from the start", () => {
        const pair = attackNamed("Rending Charges");
        expect(pair.whileHp).toEqual({ below: 0.85 });
        expect(attackNamed("Rending Charge").whileHp).toEqual({ above: 0.85 });
        const sim = createSim();
        const boss = startFight(sim);
        // Between a straight spoke and a diagonal, three tiles out: clear of both
        const spot = from(3.2, Math.PI / 8);
        place(sim, spot.x, spot.y);
        use(sim, boss, "Rending Charges");
        expect(sim.hazards).toHaveLength(8);
        const lands = [...new Set(sim.hazards.map((h) => h.landTick))];
        expect(lands.map((t) => (t - lands[0]) / TICKS_PER_SECOND)).toEqual([0, 0.6]);
        expect(sim.hazards.every((h) => h.startTick === sim.tick)).toBe(true);
        expect(hitBy(sim, 2.2)).toBe(false);
        // Missed, both: spent
        expect(sim.isExposed(boss)).toBe(true);
    });

    test("he uses phase 1's kit by his hitpoints: the pair only from 85%", () => {
        const sim = createSim(5);
        const boss = startFight(sim);
        boss.attackCooldown = 0;
        sim.player.invulnerable = 1e9;
        const seen = new Set<string>();
        for (let i = 0; i < 60 * TICKS_PER_SECOND; i++) {
            sim.player.hp = sim.player.maxHp;
            sim.step(Math.cos(i / 90) * 0.5, Math.sin(i / 90) * 0.5);
            const name = boss.bossState?.windup?.attack.name;
            if (name) {
                seen.add(name);
            }
        }
        expect([...seen].sort()).toEqual([
            "Earth",
            "Keeper's Step",
            "Rending Charge",
            "Rending Charge (diagonal)",
            "Water",
        ]);
    });

    test("nothing cuts the floor into more pieces: the Heart's always reached", () => {
        const sim = createSim(2);
        startFight(sim);
        const boss = sim.enemies.find((e) => e.def.id === OCELLUS_ID)!;
        boss.attackCooldown = 0;
        boss.hp = boss.maxHp * 0.8;
        const floor = sim.floor!;
        const pieces = () => floor["pieces"]([]).pieces;
        const start = pieces();
        for (let i = 0; i < 90 * TICKS_PER_SECOND; i++) {
            sim.player.hp = sim.player.maxHp;
            sim.player.invulnerable = 100;
            sim.step(Math.cos(i / 70) * 0.7, Math.sin(i / 110) * 0.7);
            if (i % 50 === 0) {
                expect(pieces()).toBeLessThanOrEqual(start);
            }
        }
    });
});

describe("the Anchor", () => {
    test("thrown down where you stand, boss near or not, every 10 s, standing for 6", () => {
        const sim = createSim();
        startFight(sim);
        place(sim, M.x, M.y - 10);
        expect(sim.useAbility()).toBe(true);
        expect(sim.anchors).toHaveLength(1);
        expect(sim.anchors[0]).toMatchObject({ x: M.x, y: M.y - 10 });
        run(sim, 5.9);
        expect(sim.anchors).toHaveLength(1);
        run(sim, 0.2);
        expect(sim.anchors).toHaveLength(0);
        // Not again till its 10 s are up (a press a moment early is held, as Smite's is)
        run(sim, 3.5);
        expect(sim.useAbility()).toBe(false);
        run(sim, 0.5);
        expect(sim.useAbility()).toBe(true);
    });

    test("it holds the floor within 2: earth landing there cracks the tile, and it stays", () => {
        const sim = createSim();
        const boss = startFight(sim);
        const spot = from(6, -Math.PI / 2);
        place(sim, spot.x, spot.y);
        use(sim, boss, "Earth");
        run(sim, 0.95);
        const i = tileOf(sim, spot.x, spot.y);
        const floor = sim.floor!;
        expect(floor.dropWarnAt[i]).not.toBe(-1);
        // Thrown down a tile off, as it shakes: kept, cracked
        place(sim, spot.x + 1, spot.y);
        sim.useAbility();
        expect(floor.dropWarnAt[i]).toBe(-1);
        expect(floor.cracked[i]).toBe(1);
        quiet(sim, boss);
        use(sim, boss, "Earth");
        run(sim, 4);
        expect(floor.isGone(tileOf(sim, spot.x + 1, spot.y), sim.tick)).toBe(false);
        expect(floor.isGone(i, sim.tick)).toBe(false);
    });

    test("it binds him within 4 as it lands: stunned 2.5 s, his guard down; further, nothing", () => {
        for (const [distance, bound] of [
            [3.8, true],
            [4.6, false],
        ] as const) {
            const sim = createSim();
            const boss = startFight(sim);
            const spot = from(distance, -Math.PI / 2);
            place(sim, spot.x, spot.y);
            sim.useAbility();
            expect([distance, sim.isStunned(boss), sim.isExposed(boss)]).toEqual([
                distance,
                bound,
                bound,
            ]);
            if (bound) {
                expect(sim.anchors[0].bound?.uid).toBe(boss.uid);
                run(sim, 2.6);
                expect(sim.isStunned(boss)).toBe(false);
            }
        }
    });

    test("spent, he's bound from 5; and not stunned again for 8 s, only his guard dropped", () => {
        const sim = createSim();
        const boss = startFight(sim);
        const spot = from(4.8, -Math.PI / 2 + 0.4);
        place(sim, spot.x, spot.y);
        use(sim, boss, "Rending Charge");
        run(sim, 1.35);
        expect(sim.isExposed(boss)).toBe(true);
        sim.useAbility();
        expect(sim.isStunned(boss)).toBe(true);
        run(sim, 10.1);
        place(sim, M.x, M.y - 3.5);
        sim.useAbility();
        // 8 s after the stun ended is 10.5 s after it: still in its grace
        expect(sim.isStunned(boss)).toBe(false);
        expect(sim.isExposed(boss)).toBe(true);
    });
});
