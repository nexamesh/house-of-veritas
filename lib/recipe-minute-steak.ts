import type { RecipeCreatePayload } from "@/lib/recipes"

export const MINUTE_STEAK_RECIPE: RecipeCreatePayload = {
  status: "published",
  audienceUserIds: ["hans", "irma"],
  titleEn: "Minute Steak with Onion and Fried Potatoes",
  titleAf: "Minuutbiefstuk met ui en gebraaide aartappels",
  summaryEn:
    "A thin tenderized steak cooked for about a minute after the onion and microwave potatoes. Half a stock cube goes into the onion, not onto the steak. Garlic, butter, paprika, or an egg are optional.",
  summaryAf:
    "'n Dun uitgeslane biefstuk wat omtrent 'n minuut braai nadat die ui en mikrogolf-aartappels klaar is. 'n Halwe bouillonblokkie gaan in die ui, nie op die biefstuk nie. Knoffel, botter, paprika of 'n eier is opsioneel.",
  servings: 1,
  prepMinutes: 5,
  cookMinutes: 15,
  cuisine: "Family",
  category: "Main",
  image: {
    url: "https://upload.wikimedia.org/wikipedia/commons/3/36/Steak_with_mashed_potatoes_and_caramelised_onions.jpg",
    source: "Wikimedia Commons",
    author: "E4024",
    license: "CC BY-SA 4.0",
    attributionText:
      "E4024, CC BY-SA 4.0, via Wikimedia Commons (illustrative steak, potato and onion photo)",
    retrievedAt: "2026-12-12",
  },
  ingredients: [
    {
      name: "Minute steak",
      quantity: 1,
      unit: "about 150-200 g, tenderized, patted dry",
      section: "Steak",
    },
    { name: "Salt", quantity: "to taste", section: "Steak" },
    { name: "Black pepper", quantity: "to taste", section: "Steak" },
    { name: "Oil", quantity: 1, unit: "tablespoon", section: "Steak" },
    { name: "Potatoes", quantity: 2, unit: "whole", section: "Potatoes and onion" },
    { name: "Onion", quantity: 1, unit: "chopped", section: "Potatoes and onion" },
    {
      name: "Beef stock cube",
      quantity: "1/2",
      unit: "or half a chicken stock cube",
      section: "Potatoes and onion",
    },
    { name: "Water", quantity: "a splash", section: "Potatoes and onion" },
    {
      name: "Garlic",
      quantity: 1,
      unit: "clove, sliced",
      preparationNote: "optional",
      section: "Add-ons",
    },
    {
      name: "Butter",
      quantity: 1,
      unit: "knob",
      preparationNote: "optional, on the steak at the end",
      section: "Add-ons",
    },
    {
      name: "Paprika",
      quantity: "a pinch",
      preparationNote: "optional, on the potatoes",
      section: "Add-ons",
    },
    {
      name: "Egg",
      quantity: 1,
      preparationNote: "optional, fried after the steak comes out",
      section: "Add-ons",
    },
  ],
  steps: [
    {
      order: 1,
      timerMinutes: 8,
      section: "Potatoes and onion",
      instructionEn:
        "Prick the potatoes. Microwave on high and check at 5 minutes. Keep going until a knife slides into the center. While they cook, fry the onion in the oil on medium heat with a pinch of salt until soft and lightly golden. Add the garlic now if you are using it.",
      instructionAf:
        "Prik die aartappels. Mikrogolf op hoog en toets na 5 minute. Hou aan tot 'n mes in die middel ingly. Braai intussen die ui in die olie op medium hitte met 'n knippie sout tot sag en liggies goud. Voeg nou die knoffel by as jy dit gebruik.",
    },
    {
      order: 2,
      timerMinutes: 1,
      section: "Potatoes and onion",
      instructionEn:
        "Crumble half a stock cube into the soft onion with a splash of water. Bubble for about 30 seconds, then take the onion out onto a plate. Do not put the cube on the steak or into a dry hot pan.",
      instructionAf:
        "Krummel 'n halwe bouillonblokkie in die sagte ui met 'n teugs water. Laat dit omtrent 30 sekondes borrel, en haal dan die ui uit op 'n bord. Moenie die blokkie op die biefstuk of in 'n droë warm pan sit nie.",
    },
    {
      order: 3,
      timerMinutes: 4,
      section: "Potatoes and onion",
      instructionEn:
        "Slice the potatoes. Turn the heat up and fry the slices in the same pan until the faces are brown. Salt them, and add paprika if you are using it. Take them out. If the onion bits are dark, wipe the pan and add a little fresh oil.",
      instructionAf:
        "Sny die aartappels. Skroef die hitte op en braai die skywe in dieselfde pan tot die kante bruin is. Sout hulle, en voeg paprika by as jy dit gebruik. Haal hulle uit. As die uibits donker is, vee die pan uit en sit 'n bietjie vars olie in.",
    },
    {
      order: 4,
      timerMinutes: 2,
      section: "Steak",
      instructionEn:
        "The pan must be hot. Cook the dry steak about 45 seconds on the first side, then 30 to 45 seconds on the second. Do not press it. Pepper it at the end. Put it on the onion and leave it for 1 minute. Add the butter now if you want it. Salt the steak only after you taste the stock sauce.",
      instructionAf:
        "Die pan moet warm wees. Braai die droë biefstuk omtrent 45 sekondes aan die eerste kant, dan 30 tot 45 sekondes aan die ander kant. Moenie daarop druk nie. Peper dit aan die einde. Sit dit op die ui en los dit 1 minuut. Sit nou die botter by as jy wil. Sout die biefstuk eers nadat jy die bouillonsous geproe het.",
    },
    {
      order: 5,
      timerMinutes: 1,
      section: "Steak",
      instructionEn:
        "Splash a few tablespoons of water into the empty pan, scrape up the brown bits, and pour that over the steak and onion. Fry the egg in the same pan while the steak rests if you want it. Serve with the potatoes.",
      instructionAf:
        "Gooi 'n paar eetlepels water in die leë pan, krap die bruin stukkies los, en gooi dit oor die biefstuk en ui. Braai die eier in dieselfde pan terwyl die biefstuk rus as jy dit wil hê. Bedien met die aartappels.",
    },
  ],
  alternativeMethods: [
    {
      nameEn: "No microwave",
      nameAf: "Sonder mikrogolf",
      summaryEn: "Fry the raw potato slices first. The steak is still last.",
      summaryAf: "Braai die rou aartappelskywe eers. Die biefstuk is steeds laaste.",
      steps: [
        {
          order: 1,
          timerMinutes: 15,
          instructionEn:
            "Peel and slice the potatoes raw. Fry them on medium heat for about 15 minutes, until a knife finds no hard center and the faces are brown. Salt them, add paprika if you are using it, and take them out.",
          instructionAf:
            "Skil en sny die aartappels rou. Braai hulle omtrent 15 minute op medium hitte, tot 'n mes geen harde middel vind nie en die kante bruin is. Sout hulle, voeg paprika by as jy dit gebruik, en haal hulle uit.",
        },
        {
          order: 2,
          timerMinutes: 8,
          instructionEn:
            "Fry the onion until soft and lightly golden. Add garlic near the end if you are using it. Crumble in half a stock cube with a splash of water, bubble for 30 seconds, and take the onion out.",
          instructionAf:
            "Braai die ui tot sag en liggies goud. Voeg knoffel teen die einde by as jy dit gebruik. Krummel 'n halwe bouillonblokkie met 'n teugs water in, laat 30 sekondes borrel, en haal die ui uit.",
        },
        {
          order: 3,
          timerMinutes: 2,
          instructionEn:
            "Cook the steak for about 45 seconds a side, pepper it, and rest it on the onion for 1 minute. Splash water into the pan, scrape the brown bits, and pour that over. Salt the steak only after tasting the sauce.",
          instructionAf:
            "Braai die biefstuk omtrent 45 sekondes 'n kant, peper dit, en laat dit 1 minuut op die ui rus. Gooi water in die pan, krap die bruin stukkies los, en gooi dit oor. Sout die biefstuk eers nadat jy die sous geproe het.",
        },
      ],
    },
    {
      nameEn: "Air fryer potatoes",
      nameAf: "Lugbraaier-aartappels",
      summaryEn: "The pan is only for the onion, the stock, and the steak.",
      summaryAf: "Die pan is net vir die ui, die bouillon en die biefstuk.",
      steps: [
        {
          order: 1,
          timerMinutes: 25,
          instructionEn:
            "Prick the potatoes, rub with a little oil and salt, and air fry at 200 °C for 20 to 25 minutes, turning once, until a knife slides in. Slice them. Skip the pan-fry unless you want extra colour.",
          instructionAf:
            "Prik die aartappels, vryf met 'n bietjie olie en sout, en lugbraai 20 tot 25 minute by 200 °C. Draai een keer om tot 'n mes ingly. Sny hulle. Los die panbraai, tensy jy ekstra kleur wil hê.",
        },
        {
          order: 2,
          timerMinutes: 8,
          instructionEn:
            "While they cook, fry the onion until soft. Add garlic near the end if you are using it, then half a stock cube and a splash of water. Bubble for 30 seconds and take the onion out.",
          instructionAf:
            "Braai intussen die ui tot sag. Voeg knoffel teen die einde by as jy dit gebruik, dan 'n halwe bouillonblokkie en 'n teugs water. Laat 30 sekondes borrel en haal die ui uit.",
        },
        {
          order: 3,
          timerMinutes: 2,
          instructionEn:
            "Cook the steak last for about 45 seconds a side. Rest it on the onion, then splash water into the pan and pour the scrapings over. Salt the steak only after tasting the sauce.",
          instructionAf:
            "Braai die biefstuk laaste, omtrent 45 sekondes 'n kant. Laat dit op die ui rus, gooi dan water in die pan en gooi die afkrapsel oor. Sout die biefstuk eers nadat jy die sous geproe het.",
        },
      ],
    },
  ],
}
