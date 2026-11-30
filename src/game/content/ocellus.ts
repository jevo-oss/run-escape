// Ocellus, the Archive's Heart: the final boss of The Fractured Archive, a Guardian of Guthix who'd
// take Guthix's place, fought on his own on a map of ours (scaperune/maps/archiveHeart.ts) as the
// Archivist, with the Ascension crossbows. The design and its numbers: docs/design/ocellus.md.
//
// What's built so far is its first two steps (the design's section 13): the hero and the
// crossbows, and the arena. Every id the fight will use is here, by what it is, from the
// cache (osrs-242_2026-11-03) with RuneLite's names; the later steps take theirs from here.

export const OCELLUS_ID = "ocellus";

// The Archivist (characters.ts), made for the fight: Guthix's vestments and the crossbows
export const ARCHIVIST_ID = "archivist";
export const ARCHIVIST_EQUIPMENT = {
    mitre: 10454,
    robeTop: 10462,
    robeLegs: 10466,
    cloak: 10448,
    stole: 10472,
};

// The Ascension crossbows (34681), two-handed, the raid's own weapon (weapons.ts). Fired left and
// right in turn (TFA_HUMAN_ASCENSION_CROSSBOW_FIRE_LEFT and _RIGHT): each is 1.2 s, the upper body
// only, the crossbow in that hand raised and loosed by frame 7. Held, they stand and run as
// their own (stances.ts). In flight, the Ascension bolts' item (34684) drawn as every crossbow's
// bolt is (PROJECTILE_ITEM_LOOKS): their flight graphic, ASCENSION_CROSSBOWBOLT_TRAVEL (4437), is
// the plain bolt model every crossbow's flight graphic is (3135), recoloured the bolts' pale teal
// (34132), and a few pixels long from the game's camera.
export const ASCENSION_CROSSBOWS = {
    objId: 34681,
    ready: 15110,
    walk: 15111,
    run: 15112,
    fireLeft: 15113,
    fireRight: 15115,
    bolt: 4437,
    boltItem: 34684,
};
export const ASCENSION_CROSSBOWS_ID = "ascension_crossbows";

// The fight's hits: through armour, which would stop most of each with the shop's every upgrade,
// as the Awakened fights' are (AWAKENED_HITS). The design's numbers take 50 hitpoints as a full
// save's (section 6); its scale is the tuning's, by the bots (section 9).
export const OCELLUS_HITS = { scale: 1, throughArmor: true };

// Ocellus's three forms and what's his (NpcID): the intro's Hooded Figure, phase 1's Keeper, the
// rooted arm reaching for the Blade, and the Blade in a root arm; the Blade itself; the void
// entities. Each form is size 3, scale 83.
export const OCELLUS_NPCS = {
    hoodedFigure: 16672,
    keeper: 16674,
    reaching: 16675,
    unbound: 16677,
    blade: 16683,
    voidRift: 16678,
    voidSiphon: 16679,
    voidAugmenter: 16680,
    orion: 16631,
};

// His animations (AnimationID, TFA_OCELLUS_*), by form
export const OCELLUS_SEQS = {
    keeperIdle: 14804,
    keeperWalk: 14805,
    projectile: 14806,
    charge: 14809,
    expend: 14810,
    teleportOut: 14812,
    teleportIn: 14813,
    reachingTransform: 14837,
    reachingIdle: 14839,
    unboundIdle: 14840,
    unboundIdleHigh: 14841,
    unboundWalk: 14849,
    death: 14872,
    bladeIdle: 14946,
};

// His spot animations (SpotanimID, VFX_OCELLUS_*): phase 1's orange attack (FIRE_ATTACK01, the
// design's Earth) as he casts it, in flight and landing
export const OCELLUS_SPOTS = {
    earthCast: 4231,
    earth: 4232,
    earthImpact: 4233,
};
