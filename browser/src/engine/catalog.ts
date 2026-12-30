export type ItemKind = "furniture" | "house_decor" | "backyard_decor" | "avatar_decor";
export type Item = { id: string; name: string; icon: string; kind: ItemKind; price: number; width: number; height: number };

const row = (kind: ItemKind, rows: [string, string, string, number, number?, number?][]): Item[] =>
  rows.map(([id, name, icon, price, width = 1, height = 1]) => ({ id, name, icon, kind, price, width, height }));

/** Items priced 0 are free to place without buying. */
export const CATALOG: Item[] = [
  ...row("furniture", [
    ["sofa", "Sofa", "🛋️", 0, 2, 1], ["table", "Table", "🪵", 0], ["lamp", "Lamp", "💡", 0], ["bed", "Bed", "🛏️", 0, 2, 2],
    ["chair", "Chair", "🪑", 0], ["bookshelf", "Bookshelf", "📚", 0], ["piano", "Grand piano", "🎹", 90, 2, 2],
    ["telescope", "Telescope", "🔭", 60], ["arcade", "Arcade cabinet", "🕹️", 75], ["bathtub", "Bathtub", "🛁", 50, 2, 1],
    ["tv", "Big screen", "📺", 55, 2, 1], ["drums", "Drum kit", "🥁", 65],
  ]),
  ...row("house_decor", [
    ["plant", "House plant", "🪴", 0], ["rug", "Rug", "🟪", 0, 2, 1], ["painting", "Painting", "🖼️", 25], ["candle", "Candles", "🕯️", 10],
    ["globe", "Globe", "🌍", 30], ["trophy", "Trophy", "🏆", 45], ["discoball", "Disco ball", "🪩", 70], ["crystal", "Crystal ball", "🔮", 55],
  ]),
  ...row("backyard_decor", [
    ["tree", "Tree", "🌳", 0, 2, 2], ["flowers", "Flowers", "🌷", 0], ["fountain", "Fountain", "⛲", 80, 2, 2], ["tent", "Tent", "⛺", 40, 2, 2],
    ["moai", "Mystery statue", "🗿", 60], ["swing", "Playground", "🛝", 50, 2, 2], ["campfire", "Campfire", "🔥", 20], ["snowman", "Snowman", "⛄", 25],
    ["sunflower", "Sunflower", "🌻", 8], ["palm", "Palm tree", "🌴", 30],
  ]),
  ...row("avatar_decor", [
    ["crown", "Crown", "👑", 150], ["tophat", "Top hat", "🎩", 60], ["wizardhat", "Wizard topper", "🧙", 80], ["flowercrown", "Blossom", "🌸", 30],
    ["sunglasses", "Sunglasses", "🕶️", 35], ["headphones", "Headphones", "🎧", 45], ["scarf", "Scarf", "🧣", 25], ["bowtie", "Bow", "🎀", 20], ["starpin", "Star pin", "⭐", 15],
  ]),
];
export const ITEM = new Map(CATALOG.map((i) => [i.id, i]));

export type EventKind = "trivia" | "building" | "party" | "drama" | "creative" | "social";
export const EVENT_KINDS: { kind: EventKind; label: string; icon: string; prompt: string }[] = [
  { kind: "trivia", label: "Trivia competition", icon: "🧠", prompt: "Answer five questions. The fastest minds in the city are playing too." },
  { kind: "building", label: "Building competition", icon: "🏗️", prompt: "Describe what you would build, and out of what." },
  { kind: "party", label: "Party", icon: "🎉", prompt: "What are you bringing to the party?" },
  { kind: "drama", label: "Acting and drama", icon: "🎭", prompt: "Perform a short scene or a dramatic line." },
  { kind: "creative", label: "Creative challenge", icon: "🎨", prompt: "Write a tiny poem, story or idea." },
  { kind: "social", label: "Social event", icon: "🤝", prompt: "Say hello to everyone who turned up." },
];

export const TRIVIA: { q: string; options: string[]; answer: number }[] = [
  { q: "Which planet is the largest in our solar system?", options: ["Saturn", "Jupiter", "Neptune"], answer: 1 },
  { q: "How many hearts does an octopus have?", options: ["One", "Two", "Three"], answer: 2 },
  { q: "What is the driest continent?", options: ["Antarctica", "Africa", "Australia"], answer: 0 },
  { q: "How many sides does a hexagon have?", options: ["Five", "Six", "Eight"], answer: 1 },
  { q: "Which gas do plants absorb from the air to make food?", options: ["Oxygen", "Nitrogen", "Carbon dioxide"], answer: 2 },
  { q: "What is a group of lions called?", options: ["A pride", "A pack", "A herd"], answer: 0 },
  { q: "Which metal is liquid at room temperature?", options: ["Mercury", "Silver", "Tin"], answer: 0 },
  { q: "How many strings does a standard violin have?", options: ["Four", "Six", "Five"], answer: 0 },
  { q: "Which ocean is the largest?", options: ["Atlantic", "Indian", "Pacific"], answer: 2 },
  { q: "What do you call molten rock that has reached the surface?", options: ["Magma", "Lava", "Basalt"], answer: 1 },
  { q: "What is 12 × 12?", options: ["124", "144", "142"], answer: 1 },
  { q: "Which bird cannot fly but swims superbly?", options: ["Penguin", "Puffin", "Pelican"], answer: 0 },
  { q: "How many minutes are in a day?", options: ["1,240", "1,440", "2,400"], answer: 1 },
  { q: "Which planet is known for its bright rings?", options: ["Mars", "Venus", "Saturn"], answer: 2 },
  { q: "What is the hardest natural material?", options: ["Diamond", "Quartz", "Granite"], answer: 0 },
];

export const HOUSE_SIZES = [
  { size: "cottage", label: "Cottage", price: 120 }, { size: "house", label: "House", price: 250 },
  { size: "villa", label: "Villa", price: 450 }, { size: "mansion", label: "Mansion", price: 800 },
] as const;
export type HouseSize = (typeof HOUSE_SIZES)[number]["size"];

export const PROJECTS = [
  { kind: "park", label: "New park", icon: "🌳", cost: 200, work: 8 },
  { kind: "public_space", label: "Public space", icon: "🎪", cost: 250, work: 10 },
  { kind: "road", label: "Road", icon: "🛣️", cost: 120, work: 6 },
  { kind: "housing", label: "Three new homes", icon: "🏘️", cost: 300, work: 12 },
  { kind: "neighbourhood", label: "Whole new neighbourhood", icon: "🌍", cost: 1200, work: 24 },
] as const;
export type ProjectKind = (typeof PROJECTS)[number]["kind"];

export const POLICIES = [
  { id: "family_grants", label: "Family grants", icon: "👶", blurb: "Twice as many births.", cost: 6 },
  { id: "night_markets", label: "Night markets", icon: "🏮", blurb: "Residents host events twice as often.", cost: 5 },
  { id: "detective_unit", label: "Detective unit", icon: "🔎", blurb: "Investigations gather evidence faster.", cost: 6 },
  { id: "second_chances", label: "Second chances", icon: "🌅", blurb: "Villains are more likely to rebel and return to the good side.", cost: 4 },
] as const;
export type PolicyId = (typeof POLICIES)[number]["id"];

export const STORY_THEMES = [
  { id: "mystery", label: "Mystery", icon: "🕵️", lines: ["Something is missing from {place}, and {a} was the last to see it.", "I found a note. It only says: 'Ask {b}.'", "Me? I was busy with {hobby} all evening!", "Then who left the footprints? They stop halfway across the floor.", "Look up, everyone. It was on the ceiling the whole time."] },
  { id: "adventure", label: "Adventure", icon: "🧭", lines: ["This map leads somewhere under {hood}. Who's coming?", "I'll bring snacks. {a} can bring the courage.", "There's a door here. It's humming.", "Whatever is behind it, we open it together.", "It's… a garden. A whole hidden garden!"] },
  { id: "comedy", label: "Comedy", icon: "🤡", lines: ["I've agreed to cook for two hundred people. I can only make toast.", "Then we call it a toast festival, {a}.", "I've already told the newspaper it's a tradition.", "{b}, why is the mayor holding a commemorative toaster?", "Best festival we've ever had. Same time next year?"] },
  { id: "romance", label: "Romance", icon: "🌹", lines: ["Someone keeps leaving flowers at {place}.", "They come with poems, too. Rather good ones.", "I… may know who it is, {a}.", "Is it someone who spends their free time on {hobby}?", "It was me. I just wanted {hood} to feel loved."] },
  { id: "sci-fi", label: "Sci-fi", icon: "🚀", lines: ["The observatory picked up a signal. It's in rhyme.", "Can you translate it, {a}?", "It says: 'We like your lights. May we visit {hood}?'", "Tell them yes. Tell them {b} will put the kettle on.", "They're landing. Everyone act natural!"] },
] as const;
