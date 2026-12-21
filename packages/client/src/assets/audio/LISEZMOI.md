# Musique de fond

Deux morceaux communs, `theme.mp3` et `theme2.mp3`, et trois par race (deux calmes, un de combat), enchaînés en fondu
enchaîné (voir Lecture).

## `theme.mp3`

`theme.mp3` : boucle de 2 min 25, générée avec ElevenLabs Music (modèle `eleven_music_v2_5`, instrumental,
150 s demandées, deux variantes ; la plus régulière en intensité a été retenue).

Description donnée au modèle :

> Dark cinematic electronic ambient score for a futuristic sci-fi real-time strategy game. Deep pulsing synth bass,
> slowly evolving analog pads, a subtle arpeggiated sequencer, distant metallic industrial percussion and soft low
> brass swells. Steady mid tempo around 90 BPM, tense and focused but unobtrusive, consistent energy from start to end
> so it can loop seamlessly, ending on the same texture as the opening. Instrumental, no vocals.

Traitement : fondu de sortie final coupé (145 s gardées), volume normalisé à −18 LUFS, MP3 128 kb/s :

    ffmpeg -i original.mp3 -t 145 -af "afade=t=out:st=144.9:d=0.1,loudnorm=I=-18:TP=-1.5:LRA=7" -ar 48000 -b:a 128k theme.mp3

## `theme2.mp3`

Boucle de 2 min 25, même méthode (ElevenLabs Music, modèle `eleven_music_v2_5`, instrumental, 150 s demandées, deux
variantes). Caractère voulu différent du premier : plus mécanique et moins sombre, mailloches, cloches et piano
électrique au lieu de la basse et des cuivres. Variante retenue : la plus plate (−16,5 à −14,9 LUFS à court terme sur
toute la durée, sans fondu final) ; l'autre montait peu à peu et s'éteignait dès 147 s.

Description donnée au modèle :

> Minimalist industrial electronica for a futuristic sci-fi factory-building strategy game. A hypnotic interlocking
> ostinato of plucked mallet synths and glassy bell tones, warm electric piano chords in D dorian, a low bowed cello-like
> synth drone, and soft mechanical percussion made of clicks, ticks and muted hydraulic hiss. Steady driving tempo
> around 104 BPM, determined and quietly hopeful rather than dark, focused and unobtrusive, consistent energy from start
> to end so it can loop seamlessly, ending on the same texture as the opening. Instrumental, no vocals.

Traitement : le même que `theme.mp3` (145 s gardées, −18 LUFS visés, −18,5 mesurés, MP3 128 kb/s) :

    ffmpeg -i original.mp3 -t 145 -af "afade=t=out:st=144.9:d=0.1,loudnorm=I=-18:TP=-1.5:LRA=7" -ar 48000 -b:a 128k theme2.mp3

## Morceaux des races

Un morceau par race, en plus des deux communs : `theme-industriels.mp3`, `theme-souche.mp3`, `theme-transhumants.mp3`.
Même méthode (ElevenLabs Music, modèle `eleven_music_v2_5`, 150 s, deux variantes par race, la plus régulière
retenue) et même traitement que `theme.mp3`.

Industriels :

> Heavy industrial electronic score for a sci-fi factory strategy game: rhythmic machine percussion of hammering
> presses, steam hiss and metal clanks locked to a driving 96 BPM groove, a gritty distorted synth bass ostinato, low
> brass and cello stabs, and a stern minor-key synth lead that enters and leaves. Determined, powerful, mechanical,
> unobtrusive under gameplay, consistent energy from start to end so it loops seamlessly, ending on the same texture as
> the opening. Instrumental, no vocals, about 2 minutes 30 seconds.

Souche :

> Organic alien ambient score for a sci-fi strategy game about a living hive-forest: slow breathing swells of bowed
> glass and waterphone, deep wet subterranean pulses like a heartbeat, creaking wood and rustling textures, dissonant
> microtonal string clusters and a soft wordless choir-like synth pad. Mysterious, patient and slightly unsettling, slow
> tempo around 70 BPM, unobtrusive under gameplay, consistent energy from start to end so it loops seamlessly, ending
> on the same texture as the opening. Instrumental, no vocals, about 2 minutes 30 seconds.

Transhumants :

> Nomadic sci-fi caravan score for a strategy game about an industrial convoy crossing the steppe: a steady rolling 6/8
> rhythm of frame drums and low tom, a plucked oud-like synth melody in a Phrygian mode, a sustained
> throat-singing-like low drone made of synths, distant metallic clatter of tracks and chains, warm analog pads.
> Resolute, wandering, hopeful yet weathered, mid tempo around 92 BPM, unobtrusive under gameplay, consistent energy
> from start to end so it loops seamlessly, ending on the same texture as the opening. Instrumental, no vocals, about 2
> minutes 30 seconds.

## Second morceau calme et morceau de combat de chaque race (18 décembre 2026)

Six morceaux de plus, deux par race : un second morceau calme (`theme-<race>-2.ogg`) et un morceau de combat
(`combat-<race>.ogg`). ElevenLabs Music, modèle `eleven_music_v2_5`, instrumental, 150 s demandées, une seule
génération par morceau (aucune variante, aucune reprise). Le procédé a été fixé sur `combat-industriels` (intensité
régulière, pas de fondu final), puis appliqué aux cinq autres.

Industriels, calme (`theme-industriels-2.ogg`) :

> Calm industrial ambient electronica for a sci-fi factory-building strategy game: a patient mechanical pulse of soft
> metallic percussion, ticking gears, muted hammer taps and distant conveyor clatter at 92 BPM, a warm deep analog synth
> bass line, slowly evolving low synth pads in A minor and a sparse glassy arpeggio. Focused, industrious and quietly
> confident, unobtrusive under gameplay, consistent energy from start to end with no intro and no fade-out, so it loops
> seamlessly, ending on the same texture as the opening. Instrumental, no vocals.

Industriels, combat (`combat-industriels.ogg`) :

> Intense industrial battle score for a sci-fi real-time strategy game: pounding metallic percussion of anvils, hammered
> steel plates and pneumatic pistons over a tight driving drum groove at 128 BPM, a heavy distorted low synth bass
> ostinato in D minor, aggressive gritty saw-synth stabs, low brass hits and sirens-like rising synth swells. Urgent,
> relentless and mechanical, high energy held constant from start to end with no intro and no fade-out, so it loops
> seamlessly, ending on the same groove as the opening. Instrumental, no vocals.

Souche, calme (`theme-souche-2.ogg`) :

> Slow organic dark ambient for a sci-fi strategy game about a living plant hive: deep breathing drones that swell like
> living tissue, soft hollow wooden percussion of log drums, clicking seed pods and rattles at a slow 68 BPM, creaking
> branches, dripping sap textures, low bowed strings and an eerie detuned flute-like synth. Organic, vegetal, patient
> and quietly unsettling, unobtrusive under gameplay, consistent energy from start to end with no intro and no fade-out,
> so it loops seamlessly, ending on the same texture as the opening. Instrumental, no vocals.

Souche, combat (`combat-souche.ogg`) :

> Tense organic battle score for a sci-fi strategy game about a living plant hive at war: urgent pounding wooden
> percussion of log drums, hollow gourds and frantic shakers at 120 BPM, a growling living bass drone that pulses like a
> heartbeat, dissonant scraping cello clusters, swarming insect-like tremolo strings and menacing low wooden flutes.
> Ominous, feral and relentless, high energy held constant from start to end with no intro and no fade-out, so it loops
> seamlessly, ending on the same groove as the opening. Instrumental, no vocals.

Transhumants, calme (`theme-transhumants-2.ogg`) :

> Calm nomadic caravan music for a sci-fi strategy game about a convoy crossing the steppe: a steady walking rhythm of
> soft frame drums and hand percussion at 84 BPM, a bowed fiddle and plucked lute-like strings playing a wistful modal
> melody in D Dorian, a low sustained drone, gentle breathy wind and wooden flute gusts, faint distant clinking of
> harness bells. Wandering, warm, patient and hopeful, unobtrusive under gameplay, consistent energy from start to end
> with no intro and no fade-out, so it loops seamlessly, ending on the same texture as the opening. Instrumental, no
> vocals.

Transhumants, combat (`combat-transhumants.ogg`) :

> Driving nomadic battle score for a sci-fi strategy game about a caravan defending itself on the steppe: thundering
> marching war drums, large frame drums and low toms in a galloping 6/8 rhythm at 132 BPM, fierce fast bowed fiddles and
> low cello ostinato in E Phrygian, a deep growling drone, howling wind gusts and clanking metal tracks and chains.
> Fierce, urgent and defiant, high energy held constant from start to end with no intro and no fade-out, so it loops
> seamlessly, ending on the same groove as the opening. Instrumental, no vocals.

Traitement : montée d'entrée et fondu final du modèle coupés (bornes mesurées seconde par seconde), fondus de 30 ms
et 100 ms aux coupures, volume normalisé (−18 LUFS pour les calmes, −16,5 pour les combats, un peu plus présents),
Opus 96 kb/s dans un conteneur OGG (Chrome le décode ; 1,7 à 2 Mo par morceau contre 2,3 Mo en MP3 128 kb/s) :

    ffmpeg -ss DÉBUT -t DURÉE -i original.mp3 -af "afade=t=in:d=0.03,afade=t=out:st=DURÉE-0.1:d=0.1,loudnorm=I=-18:TP=-1.5:LRA=7" -ar 48000 -c:a libopus -b:a 96k -vbr on sortie.ogg

| Fichier | Extrait gardé | Durée | Taille | Intensité |
|---|---|---|---|---|
| `theme-industriels-2.ogg` | 8 – 150 s (montée d'entrée) | 2 min 22 | 2,0 Mo | −18,2 LUFS |
| `combat-industriels.ogg` | 0 – 150 s | 2 min 30 | 1,7 Mo | −16,4 LUFS |
| `theme-souche-2.ogg` | 14 – 145 s (longue montée, fondu final) | 2 min 11 | 1,7 Mo | −17,9 LUFS |
| `combat-souche.ogg` | 0 – 150 s (−1,2 dB après loudnorm) | 2 min 30 | 1,8 Mo | −16,5 LUFS |
| `theme-transhumants-2.ogg` | 3,5 – 143,5 s (montée, fondu final) | 2 min 20 | 1,9 Mo | −17,6 LUFS |
| `combat-transhumants.ogg` | 0 – 145,5 s (fondu final ; −0,9 dB) | 2 min 25 | 1,7 Mo | −16,5 LUFS |

## Lecture

`packages/client/src/audio/music.ts` : dès que la race du joueur est connue (`setMusicRace`, appelé par la mise à
jour de l'interface), son premier morceau entre en fondu enchaîné, puis l'ordre de passage est : premier morceau de la
race, `theme`, second morceau de la race, `theme2`. Avant (salon), seuls les deux communs alternent. Les morceaux
alternent, avec un fondu enchaîné de 6 s de l'un à l'autre.

Combat : deux attaques subies (événement `ATTACKED` de la simulation, sur un de nos bâtiments ou une de nos unités,
chez nous ou au loin) en moins de 15 s font entrer le morceau de combat de la race en fondu enchaîné de 3 s
(`musicAttacked`, appelé par `clientEvents.ts`) ; il tourne en boucle (fondu de 6 s sur lui-même) tant que les attaques
continuent. 45 s après la dernière, l'ordre de passage reprend, en fondu de 6 s, au morceau qui suit le dernier morceau
calme joué.

Seul le premier morceau est attendu au démarrage ; les autres (et celui du combat) se téléchargent ensuite, et chacun
n'est décodé que 20 s avant son entrée (ou à l'entrée en combat) puis libéré à sa fin (un morceau décodé pèse une
cinquantaine de Mo). Volume réglable dans le panneau Réglages, mémorisé dans le navigateur ; à zéro, la musique est
coupée. Pour ajouter un morceau : même traitement, puis une entrée dans `TRACKS`.

# Annonces vocales

`voix/*.mp3` : annonces générées avec ElevenLabs (synthèse vocale, modèle `eleven_v4`, voix « Oscar Doré - News
Narrator », française, nette et posée), première prise de deux :

| Fichier | Texte |
|---|---|
| `commandant.mp3` | « Alerte. Robot de commandement attaqué. » |
| `attaque.mp3` | « Alerte. Nous sommes attaqués. » |
| `recherche.mp3` | « Recherche terminée. » |
| `energie.mp3` | « Énergie insuffisante. » |
| `eau.mp3` | « Eau insuffisante. » (Souche : l'eau ne couvre plus l'entretien des organismes) |
| `dessechement.mp3` | « Alerte. Nos organismes se dessèchent. » (Souche : réserve d'eau vide au-delà du délai de grâce) |

Lignes ajoutées le 9 décembre 2026 (même voix, une prise) :

| Fichier | Texte |
|---|---|
| `ver.mp3` | « Alerte. Vibrations dans le sable. » (présage du ver des dunes sous nos unités) |
| `missile.mp3` | « Alerte. Lancement de missile détecté. » (missile stratégique ennemi) |
| `orbitale.mp3` | « Alerte. Frappe orbitale imminente. » (canon orbital ennemi) |
| `gisement.mp3` | « Gisement épuisé. » |
| `gisement-bas.mp3` | « Gisement presque épuisé. » (15 % restants) |
| `allie.mp3` | « Allié attaqué. » |
| `signal.mp3` | « Signal allié. » (ping d'un allié) |
| `tripodes.mp3` | « Alerte. Invasion de tripodes détectée. » |

Une voix par race (9 décembre 2026, modèle `eleven_v4`, une prise par ligne), mêmes textes ; le commandant est nommé
selon la race. Une ligne absente d'un dossier prend la voix des Industriels (`voiceUrl` dans `voice.ts`).

- `souche/` : voix « Valentin - French ASMR Voice & Whisper », française, chuchotée (texte précédé de la balise
  `[whispering]`). `commandant.mp3` : « Alerte. La Reine est attaquée. » ; puis `attaque`, `recherche`, `energie`,
  `eau`, `dessechement`, `ver`, `missile`, `orbitale`, `allie`, `signal`, `tripodes` (pas de gisement : la Souche
  n'extrait pas de minerai).
- `transhumants/` : voix « Céline | Chaleureuse et immersive », française. `commandant.mp3` : « Alerte. L'Arche est
  attaquée. » ; puis `attaque`, `recherche`, `energie`, `missile`, `orbitale`, `allie`, `signal`, `tripodes` (ni eau,
  ni ver des dunes, qui les ignore, ni gisement qui s'épuise).

- `anciens/` (21 décembre 2026) : voix « Justin Doré - Documentary Narrator », française, grave, calme et lente,
  faite pour les civilisations anciennes et les mystères ; modèle `eleven_v4`, une seule génération (une prise),
  texte précédé de la balise `[solemn]`. Une seule ligne pour l'instant : `artefact.mp3`, « Artefact étudié. Un
  savoir nous revient. » (fin de l'étude d'un artefact). Les autres lignes prennent la voix des Industriels.

Traitement : silences de début et de fin coupés, volume normalisé à −16 LUFS, MP3 mono 64 kb/s :

    ffmpeg -i prise.mp3 -af "silenceremove=start_periods=1:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_threshold=-45dB,areverse,loudnorm=I=-16:TP=-1.5:LRA=7" -ac 1 -b:a 64k sortie.mp3

Le timbre de chaque race est ajouté à la lecture (`voice.ts`) : chœur de chuchotements pour la Souche (copies
retardées de 21 et 34 ms qui ondulent, graves relevés, +3,5 dB), radio de caravane pour les Transhumants (bande
320 Hz – 3,4 kHz, présence à 1,8 kHz, saturation douce, souffle d'ouverture de 70 ms), voûte de pierre pour les Anciens
(réverbération calculée de 2,2 s, passée sous 3,2 kHz et mêlée à 42 %, graves relevés de 3 dB). Celui des Industriels, légèrement robotique : modulation en anneau
discrète à 45 Hz, filtre en peigne de 6 ms, bande 220 Hz – 5,2 kHz), ce qui permet de le doser sans régénérer les voix.
