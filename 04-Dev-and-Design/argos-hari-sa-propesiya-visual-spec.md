# Argos: Hari sa Propesiya — Visual Architecture & Character Design Specification

**Document ID:** `04-DEV-UI-ARGOS-CH1-001`  
**Designer:** Iris (`@ui-designer`, UI/UX Designer & Visual Architect)  
**Collaborator:** Panel (`@comic-creator`)  
**Story & IP:** Master Roberto A. Dela Rosa — *Argos: Hari sa Propesiya*, Chapter 1 ("Raven Cruz")  
**Status:** Specification Ready for Production & Vault Storage  
**Related Notes:** [[04-Dev-and-Design/argos-hari-sa-propesiya-manhua-bible]]

> **Deliverable Note:** All visual assets, character sheets, overlays, and prompt templates below are **design specifications** rather than rendered image deliverables.

---

## 1. Visual Direction & Aesthetic Pillar

- **Style Target:** Semi-realistic modern Asian webtoon / manhua (clean crisp lineart with varied line weight, cel-shaded base + soft volumetric airbrush lighting, atmospheric depth gradients).
- **Thematic Contrast:** *Grounded Philippine university realism* (humid August daylight, tiled hallways, campus chatter) colliding with *ancient prophetic dread* (fractured crimson-violet psychic resonance and royal gold luminescence).
- **Lineart Rules:**
  - **Foreground Characters:** `#1A1625` (Deep Ink Plum-Black, never pure `#000000` except during psychic fracture panels).
  - **Chapel / Infirmary Interiors:** `#343A4A` (Soft Slate Lineart, 0.8× stroke weight to push architecture back).
  - **Psychic VFX / Aura Edges:** No dark outline—use additive glow strokes (`Screen` / `Color Dodge` layers).

---

## 2. Color Palette & Mood System (Chapter 1 Environments)

### 2.1 Environment Palette Matrix

| Environment | Lighting Mood | Primary BG / Shadow | Midtone / Surface | Accent / Rim Light | Atmospheric & VFX Cues |
|---|---|---|---|---|---|
| **1A. QMU Chapel (Exterior)** | Humid August afternoon; harsh tropical sun | `#4A3728` (Warm Umber Shadow) | `#E8D8BE` (Sun-bleached Stucco) | `#FFB84D` (Golden August Sun) | Heat-haze gradient at horizon, sharp cast shadows, cicada/summer air warmth |
| **1B. QMU Chapel (Interior & Chess Board)** | Cool sanctuary stillness; sacred hush | `#141B29` (Deep Nave Navy) | `#8FA1B3` (Cool Veined Marble) | `#67D4E8` / `#F3C669` (Stained-Glass Cyan & Amber) | Diagonal sunbeams with floating dust motes (`15–30%` opacity); shallow DOF focusing sharply on the chess board (`#2B1D14` dark wood & `#EDE6D6` ivory) |
| **2A. Campus Classroom (Pre-Pulse)** | Bright, lively, noisy university afternoon | `#5C677D` (Soft Chalkboard Shadow) | `#F4EFE6` (Warm Classroom Cream) | `#3B82F6` (QMU Uniform/Sky Accent) | Even daylight fill from tall jalousie/glass windows, lively ambient bounce, clean legible midtones |
| **2B. Synchronized Guardian Pulse** | Sudden reality fracture; visceral dread | `#09030B` (Void Abyss Black) | `#3D081E` (Bruised Crimson Shadow) | `#E11D48` (Pulse Crimson) + `#8B5CF6` (Psychic Violet) | Screen-space chromatic aberration (`4–6px` RGB split), radial shockwave ripples, inverted-contrast flash frame for Jessie + the 5 distant Guardians |
| **3. School Infirmary** | Sterile, cold, claustrophobic fluorescence | `#1E2E33` (Damp Clinical Shadow) | `#DCE8E6` (Disinfectant Mint-White) | `#99F6E4` (Harsh Fluorescent Tube) | Slight greenish-cyan overhead cast on skin tones (making Raven look noticeably pale/ashy), crisp curtain folds, glistening specular highlights on Raven's tears & cold sweat |
| **4A. Ambulance Transit** | Urgent, kinetic, disorienting motion | `#0B101D` (Tunnel/Asphalt Dark) | `#283548` (Brushed Metal Interior) | `#EF4444` / `#38BDF8` (Siren Red & Strobe Blue) | Directional radial motion blur on exterior streaks, alternating red/blue rim washes across Aquila's anxious face and EMT silhouettes |
| **4B. Cardinal Hospital (Cliffhanger)** | Cold clinical stillness broken by prophecy | `#0B131E` (ICU Night Slate) | `#CBD5E1` (Sterile Sheet Gray-Blue) | `#F59E0B` -> `#FDE68A` (Royal Prophetic Gold Rim) | Cool flat monitor/room glow (`#38BDF8` heartbeat line) sharply contrasted by a warm, inexplicable golden-amber rim light grazing Raven's twitching fingers in the final panel |

### 2.2 CSS / Design Token Reference (For Web Reader & Preview UI)

```css
:root {
  /* Chapel Tokens */
  --chapel-ext-sun: #FFB84D;
  --chapel-ext-stone: #E8D8BE;
  --chapel-int-navy: #141B29;
  --chapel-int-marble: #8FA1B3;
  --chapel-stained-cyan: #67D4E8;
  --chapel-stained-gold: #F3C669;

  /* Classroom & Guardian Pulse Tokens */
  --campus-daylight: #F4EFE6;
  --campus-uniform-accent: #3B82F6;
  --pulse-void: #09030B;
  --pulse-crimson: #E11D48;
  --pulse-violet: #8B5CF6;

  /* Infirmary Tokens */
  --infirmary-mint: #DCE8E6;
  --infirmary-fluorescent: #99F6E4;
  --infirmary-shadow: #1E2E33;

  /* Ambulance & Cardinal Hospital Tokens */
  --ambulance-siren-red: #EF4444;
  --ambulance-siren-blue: #38BDF8;
  --hospital-slate: #0B131E;
  --prophecy-gold-core: #FDE68A;
  --prophecy-gold-rim: #F59E0B;
}
```

---

## 3. Character Visual Sheets & Consistency Rules

### 3.1 Raven Cruz (Protagonist — "Hari sa Propesiya")
- **Height & Build:** `~5'5"` (`~165 cm`), slender, slightly narrow shoulders, understated presence—blends into crowds until framed closely.
- **Head, Hair & Face:**
  - Messy-neat dark charcoal-black hair (`#1C1E26`), medium-short with soft bangs grazing just above the eyebrows.
  - **Signature Cue:** Quiet, weary, perceptive eyes (`#2E293A` dark slate-iris with subtle under-eye shadow—not cartoonishly dark, just quiet fatigue); calm, composed brow even under strain.
- **Wardrobe (Chapter 1):**
  - QMU 3rd-year irregular student attire: crisp but slightly worn short-sleeved white polo/uniform over a muted dark inner tee, dark slacks, worn canvas/leather satchel strap across the chest.
- **Subtle Royal / Prophetic Motif Cues:**
  - Never overt fantasy armor in Ch. 1—keep it embedded in realism:
    1. A subtle geometric crease/crest pattern on a worn brass collar pin or watch clasp (`#D4AF37` tarnished gold).
    2. Chess framing motif: Raven is frequently aligned with the **King** piece in chapel/board compositions (haloed unintentionally by stained-glass geometry behind his head).
    3. Faint golden-amber catchlight in his pupils during the hospital cliffhanger.
- **Signature Accent Color:** `#8B5CF6` (Dormant Twilight Indigo) shifting to `#F59E0B` (Awakening Royal Gold).
- **Consistency Rules:** Keep Raven's posture slightly inward/guarded when speaking to peers; during collapse/infirmary scenes, desaturate his warm skin base (`#E4C3AD`) by `-25%` toward cool pale (`#D8D6D8`) so his physical shock reads immediately.

---

### 3.2 Aquila Santos (Deuteragonist / Loyal Companion)
- **Height & Build:** `~5'5"` (`~165 cm`), matching Raven's eye level directly (crucial for two-shot framing!), lean and agile silhouette.
- **Head, Hair & Face:**
  - **Nose:** Distinctly **pointed nose**—clean angular bridge in 3/4 and profile views.
  - **Hair:** Long dark-brown/espresso hair (`#2D1E18`) tied up in a **high/mid ponytail** with **loose framing strands over the forehead and temples** that move dynamically when she turns or panics.
  - **Eyes:** Large, expressive, **anxious eyes** (`#5C3A21` warm amber-brown), slightly upturned outer corners, expressive brows that knit tightly during worry.
- **Wardrobe (Chapter 1):**
  - Practical **warm-toned jacket with visible front/side pockets** (olive-ochre `#A47E4F` or warm terracotta-camel `#B4654A`) worn open over QMU top; hands frequently tucked into or gripping the jacket pockets when anxious.
- **Signature Accent Color:** `#D97706` (Warm Amber / Terracotta).
- **Consistency Rules:** Always render the loose forehead strands (at least 2–3 distinct wisps) and the jacket pockets. Her warm palette must deliberately contrast the cold mint of the infirmary and blue/slate of Cardinal Hospital so the reader anchors emotionally to her worry.

---

### 3.3 Jessie Danao (Guardian — Water / Fluid Resonance)
- **Height & Build:** Medium height (`~5'8"` / `173 cm`), **lean** athletic build, relaxed shoulders, balanced weight distribution.
- **Skin & Facial Hair:**
  - **Kayumanggi skin** (`#B67D52` warm sun-kissed bronze-brown with `#8C5835` cool-umber shading).
  - **Thin mustache and light beard** (neatly trimmed along the upper lip and jawline—keep lines subtle and sparse, not heavy/bushy).
- **Head, Hair & Face:**
  - **Short, neat, slightly curly dark hair** (`#1B1817`) with clean tapered sides and natural curl texture along the crown.
  - **Sharp eyes** (`#261C15`, focused narrow-almond gaze) and a **straight nose** (clean rectilinear bridge in profile).
- **Stance & Body Language:**
  - **Fluid, water-like relaxed stance**—weight shifted effortlessly onto one hip/heel, loose wrists, unhurried posture even in a noisy classroom—which makes his sudden freeze during the Guardian Pulse dramatically jarring.
- **Signature Accent Color:** `#0EA5E9` (Cerulean Current) fractured by `#E11D48` (Pulse Crimson) during resonance.
- **Consistency Rules:** Preserve the kayumanggi warmth across lighting shifts (use warm bounce light rather than turning him gray in shadows). Do not exaggerate his facial hair—keep it clean, youthful-mature, and sharp.

---

### 3.4 Alice (Campus Friend / Bright Emotional Anchor)
- **Build:** Balanced, healthy medium-petite build (`~5'3"`–`5'4"`).
- **Head, Hair & Face:**
  - **Round face** with soft cheeks and **fair, smooth skin** (`#F5DDD0` warm ivory-peach).
  - **Bright smile** (open, genuine warmth; gentle smile lines at cheek apples) and **lively eyes** (`#4E342E` bright warm brown with large crisp catchlights).
  - **Hair:** **Medium-length chestnut-reddish hair** (`#7C3A2D` base with `#A4513B` warm copper highlights) featuring **curled ends** resting just around the collarbone/shoulders.
- **Wardrobe (Chapter 1):**
  - Clean, put-together QMU student wear with subtle soft-pastel accessories (e.g., slim hairclip or pastel cardigan/bag strap `#F4A261` / `#E76F51`).
- **Signature Accent Color:** `#E76F51` (Chestnut Coral).
- **Consistency Rules:** Maintain the rounded cheek contour and inward/outward curled hair ends on every angle; her bright specular eye highlights are her instant visual signature.

---

### 3.5 Supporting QMU Cast (Chapter 1 Classroom & Campus Ensemble)
*(Visual specifications designed for immediate silhouette differentiation alongside the core cast)*

| Character | Silhouette & Proportions | Hair & Facial Cues | Wardrobe / Prop Cue | Color Accent |
|---|---|---|---|---|
| **Eliza** | Slim, upright posture (`~5'4"`), poised neck | Sleek shoulder-length straight black hair tucked behind one ear; observant, slightly guarded eyes | Neat QMU blouse + slim wristwatch + structured tote/notebook clutched at chest | `#6366F1` (Muted Periwinkle) |
| **JJ Arriola** | Tall-ish, broad-shouldered casual slump (`~5'10"`) | Tousled dark side-parted hair, expressive grinning mouth, easygoing brow | Unbuttoned overshirt or rolled sleeves, lanyard hanging loose, casual backpack on one shoulder | `#10B981` (Sage Emerald) |
| **Ryan Garcia** | Compact, wiry, energetic build (`~5'6"`) | Short spiky/textured crop, wide alert eyes, quick expressive eyebrows | Rolled sleeves, sporty wristband, leaning forward over desk | `#F59E0B` (Bright Marigold) |
| **Boogie Lapid** | Sturdy, stocky/broad frame (`~5'9"`), grounding presence | Buzz/short fade or rounded crop, warm friendly square jaw, thick brows | Relaxed open-collar polo or hoodie layered over uniform, heavy-set friendly stance | `#64748B` (Slate Steel) |

---

### 3.6 Visual Motif: The 6 Guardians' Psychic Link
To communicate that **Jessie + the 5 distant Guardians** experience a synchronized supernatural event without slowing down Chapter 1 with lore dumps, apply this strict **3-Layer Link System**:

1. **The Fracture Flash (1-Frame Beat):** A sudden `45°` jagged dark-crimson/violet tear (`#E11D48` core, `#8B5CF6` outer bloom) slicing behind the Guardian's head/chest.
2. **Synchronized Eye-Glint:** All 6 Guardians exhibit an identical micro-pinpoint **crimson-violet ring reflection** inside their pupils—even those shown only in silhouette or partial crop.
3. **Concentric Resonance Ripple:** Translucent hexagonal/circular shockwave rings radiating outward from the sternum (`3` nested rings at `60%`, `35%`, `15%` opacity), linking Jessie's classroom panel directly into a rapid vertical montage of 5 distinct geographic/lighting silhouettes (e.g., library window, rooftop wind, jeepney/commute shadow, corridor, rain-lit glass).

---

## 4. Vertical-Scroll Manhua Layout & Typography Specs

### 4.1 Canvas & Export Dimensions
- **Working Master Width:** `1600 px` (`@2x` retina/print-safe master at `300 DPI` equivalent).
- **Webtoon / Manhua Delivery Width:** `800 px` (`@1x` standard vertical strip).
- **Slice Height:** `1280 px` to `1600 px` per `.jpg`/`.webp` strip slice (never cut mid-speech-bubble or mid-eye-level).
- **Safe Margins:** `48 px` left/right inner safe zone on `800 px` canvas (`96 px` on `1600 px` master) so speech bubbles never clip on narrow mobile screens.

### 4.2 Gutter Spacing Rhythm (Pacing Architecture)
Use vertical whitespace (`#FFFFFF` in bright campus scenes, transitioning via gradient to `#080B11` / `#09030B` during the Pulse and Hospital cliffhanger) as a cinematographic timer:

| Transition / Beat Type | Gutter Height (`800px` scale) | Background Gutter Tone | Narrative Function |
|---|---|---|---|
| **Rapid Action / Chess Exchanges** | `24 – 48 px` | Matches scene shadow or thin dark bleed | Quick call-and-response, chess piece moves, sudden classroom panic |
| **Standard Dialogue Beats** | `80 – 120 px` | Clean `#F8FAFC` or `#0F172A` | Comfortable reading flow during campus banter |
| **Dramatic Pause / Dread** | `180 – 260 px` | Smooth vertical gradient (`Light -> Deep Slate/Abyss`) | Entering QMU Chapel quiet; Raven's trembling silence in the Infirmary |
| **Prophetic / Cliffhanger Silence** | `320 – 420 px` | Pure `#080B11` -> `#1A1205` warm gold vignette | Leads the reader's eye down into the final zoomed-in frame of **Raven's moving hand** under golden rim light |

### 4.3 Speech Bubble & Caption Styling
- **Base Font (Dialogue):** Clean rounded comic sans-serif (e.g., *Anime Ace 2.0*, *CC Wild Words*, or *Komika Text* / *Plus Jakarta Sans Medium* for modern webtoon clarity); `15–17 pt` at `800 px` width, line-height `1.35`, centered alignment.
- **Standard Dialogue Bubble:** `#FFFFFF` fill, `2 px` `#1A1625` stroke, soft organic ellipse with slim curved tail pointing toward speaker's mouth.
- **Weak / Trembling Speech (Raven in Infirmary):** Irregular dashed or jittered `1.5 px` stroke (`#475569`), slightly smaller `13–14 pt` text, muted `#F1F5F9` fill.
- **Internal Thought / Prophetic Whisper:** Borderless soft translucent cloud or rounded rectangle (`rgba(15, 23, 42, 0.82)` with `#E2E8F0` italic text) for quiet internal dread.
- **Urgent / Panic Speech (Aquila / Classroom / Ambulance):** Spiked/burst polygon tail, bolded keywords (`+15%` scale), `2.5 px` `#1A1625` stroke.
- **Psychic Pulse Resonance (Guardians):** Inverted dark bubble (`#120617` fill, `#E11D48` / `#8B5CF6` glowing border, crisp `#FDE8F2` text).
- **Scene Location Captions:** Minimal sharp-cornered dark bar (`#0F172A` at `90%` opacity, `1 px` `#D4AF37` gold left accent rule, uppercase tracked sans-serif e.g. `QMU CHAPEL — AUGUST`).

### 4.4 Tagalog SFX Treatment
- **Typography & Rendering:** Hand-lettered brush-vector or jagged katakana-inspired Latin display forms; always integrate into scene perspective rather than floating flatly over art.
- **Chapter 1 Key Tagalog SFX Spec:**
  - **Chess Piece Placement:** `KLAK!` — Crisp `#F3E8D2` ivory fill, `#2B1D14` thick `3 px` hard outline, slight horizontal shear, tucked tightly beside the chess piece base.
  - **Heartbeat / Guardian Pulse:** `TUG-DUG` / `DUG-DUG...` — Heavy distressed brush lettering in `#E11D48` crimson with `#8B5CF6` outer glow and subtle halftone shatter.
  - **Psychic Fracture / Chair Scrape:** `KRRK!` / `SKRRT` — Jagged angular strokes, `#FFFFFF` core with `#1A1625` heavy split-shadow.
  - **Infirmary Trembling / Whispering Cold:** `N-Nginig...` / `Shhhk...` — Thin shaky pen-stroke `#94A3B8` at `70%` opacity near Raven's hands/shoulders.
  - **Ambulance Siren:** `WII-UU— WII-UU—` — Stretched kinetic italic streaks alternating `#EF4444` (red) and `#38BDF8` (blue) bleeding across the panel edges.

---

## 5. Image-Generation Prompt Templates (Specifications Only)

> **Important:** The templates below are **specifications** for AI-assisted concept art or consistency sheets, not rendered deliverables. Replace bracketed variables as needed.

### 5.1 Character Sheet Template — Raven Cruz
```text
Modern semi-realistic Korean/Filipino webtoon manhua character reference sheet, full body front view, 3/4 view, and 3 close-up expression portraits (calm weary, subtle shock, trembling pale). Raven Cruz, Filipino male university student, ~5'5" slender build, messy-neat dark charcoal-black hair with soft bangs above eyebrows, quiet weary dark slate eyes with subtle under-eye fatigue. Wearing crisp slightly worn white short-sleeve university polo uniform over dark undershirt, dark slacks, worn brass collar pin with tiny subtle geometric royal crest, dark satchel strap. Clean #1A1625 ink lineart, cel shading with soft gradients, neutral studio light-gray background (#E2E8F0), high consistency, no text overlays --ar 16:9
```

### 5.2 Character Sheet Template — Aquila Santos
```text
Modern semi-realistic webtoon manhua character reference sheet, full body front view, 3/4 view, and expression portraits (anxious worry, urgent shouting, relieved focus). Aquila Santos, Filipina female university student, ~5'5" lean agile build, distinctly pointed nose, anxious expressive amber-brown eyes, long dark espresso hair tied in a high ponytail with loose wispy framing strands across her forehead and temples. Wearing a warm terracotta-ochre utility jacket with visible front pockets open over a neat college blouse, dark trousers. Clean ink lineart, warm-toned cel shading, neutral off-white background, no text overlays --ar 16:9
```

### 5.3 Character Sheet Template — Jessie Danao
```text
Modern semi-realistic webtoon manhua character reference sheet, full body relaxed fluid stance and close-up portrait. Jessie Danao, Filipino male student, medium height, lean athletic build, kayumanggi warm bronze-brown skin, short neat slightly curly black hair, straight nose, sharp focused eyes, thin neatly trimmed mustache and light beard along jawline. Wearing casual university polo with rolled sleeves, relaxed water-like balanced posture. Subtle cerulean-blue accent lighting, clean manhua lineart, neutral background, no text overlays --ar 16:9
```

### 5.4 Character Sheet Template — Alice
```text
Modern semi-realistic webtoon manhua character reference sheet, full body standing pose and close-up smiling portrait. Alice, young female university student, balanced build, round face, fair smooth skin, bright genuine smile, lively warm-brown eyes with crisp highlights, medium-length chestnut-reddish hair with softly curled ends at collarbone. Wearing tidy university attire with subtle warm coral cardigan/accent. Clean manhua lineart, bright soft daylight shading, neutral background, no text overlays --ar 16:9
```

### 5.5 Chapter 1 Cover Art / Key Visual Template
```text
Vertical manhua cover key art for "Argos: Hari sa Propesiya" Chapter 1, dramatic split-lighting composition. Center-foreground: Raven Cruz (slender Filipino student, ~5'5", messy dark hair, quiet weary eyes) standing in front of an ornate wooden chessboard inside a cool marble and stained-glass university chapel bathed in floating dust motes. Behind him, a subtle fracture of dark crimson and psychic violet energy (#E11D48, #8B5CF6) cracks across the stained glass, while a single warm golden-amber royal rim light (#F59E0B) catches his profile and outstretched hand. Crisp modern webtoon illustration style, cinematic depth of field, rich color contrast, leave clean negative space at top 20% for title typography, no embedded text --ar 9:16
```
