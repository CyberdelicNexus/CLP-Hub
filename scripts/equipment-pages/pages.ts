/**
 * The two equipment pages handed to participants with the kit (QR on the A5
 * card): getting the headset ready, and sending it back. Spanish text from the
 * founder's document "Clear Light · CLP Hub · Preparación y devolución"
 * (revised 2026-12-20), word for word except that the strap is never called
 * "Elite" (D-191); the looping clips are the numbered files of
 * "Clear-Light-Videos-en-Bucle.zip", placed where its table says, cut out of
 * their dark frame by ./crop-clips.py. Step 5 (Wi-Fi) has one headset
 * screenshot per step from "Clear-Light-Capturas-Wi-Fi.zip" (D-183); step 4
 * has the picture of how to hold the controllers
 * ("Clear-Light-Como-Sujetar-los-Mandos.webp", cut to 16:9).
 *
 * Loaded by scripts/seed-equipment-pages.ts. Not yet in the document, and so
 * not on the pages:
 *  - the illustration of the full kit (charger, two spare AA batteries, the
 *    form). Clip 01 stands in for it, so step 1 asks the reader to compare
 *    with the list rather than "con la ilustración";
 *  - a photo of the charging port at the back of the strap, for step 2.
 * The return page has no booking: the team tells each participant the pickup
 * date (D-191).
 */
import type { ContentBlock, LeafContentBlock } from "@/domain/content";
import { markdownAstToRichTextDoc, plainTextToRichTextDoc, type RichTextDoc } from "@/domain/rich-text";
import { STUDY_EMAIL, STUDY_WHATSAPP_URL } from "@/content/contact";

type DocNode = RichTextDoc["content"][number];

/**
 * A media file's public URL: a clip cut to its drawing, in the drawing's own
 * proportions, used at every width (D-179, D-185), or a Wi-Fi screenshot set
 * whole on a 16:9 frame (D-183).
 */
export interface Clip {
  url: string;
}

export type ClipLookup = (id: string) => Clip;

/**
 * The clips and images each page uses, by the file-name prefix before the
 * first dash ("02" for 02-carga-las-gafas.mp4), so the script uploads only
 * these. Clip 07 (version 2, the strap with the battery) is three scenes cut
 * apart: 07a puts the headset on, 07b turns the back wheel, 07c adjusts the
 * top strap (D-181). wifi1 to wifi5 are the Wi-Fi screenshots, one per step,
 * in place of the screen recording that showed them all in one loop (D-182,
 * replaced by D-183). "mandos" is the picture of how to hold the controllers.
 * Clip 02 (the cable in the headset itself) is no longer used: charging goes
 * through the back of the strap (D-191).
 *
 * Every clip shows its drawing alone, with no band around it, in the
 * proportions the drawing has; the player takes them from the file (D-185).
 * Clips 04, 09 and 10 come from the zip's vertical (movil) files, like
 * 07. Clip 04 stays one clip although its two scenes are framed differently
 * (opening the controller and changing the battery is wide, closing the
 * cover is tall): both are cut to the same square, which holds all of each
 * scene's action (D-186). Clip 05 keeps the wide picture with its list,
 * filling the whole frame.
 */
export const CLIPS_USED = {
  "preparacion-vr": ["01", "03", "04", "05", "06", "mandos", "07a", "07b", "07c", "09", "10", "wifi1", "wifi2", "wifi3", "wifi4", "wifi5", "14"],
  "preparacion-equipo": ["15", "17", "18", "20"],
} as const;

const MAIL = `[${STUDY_EMAIL}](mailto:${STUDY_EMAIL})`;

function heading(level: 2 | 3, text: string): DocNode {
  return { type: "heading", attrs: { level }, content: [{ type: "text", text }] };
}

function text(md: string): LeafContentBlock {
  return { type: "TEXT", align: "left", content: markdownAstToRichTextDoc(md) };
}

function section(title: string, md?: string): LeafContentBlock {
  const nodes = [heading(2, title), ...(md ? markdownAstToRichTextDoc(md).content : [])];
  return { type: "TEXT", align: "left", content: { type: "doc", content: nodes } };
}

/** A numbered step: the instruction's first sentence in bold, the rest below. */
function step(n: number, title: string, md?: string): LeafContentBlock {
  return {
    type: "TECHNICAL_STEP",
    step: n,
    color: "chart-1",
    titleContent: plainTextToRichTextDoc(title),
    ...(md ? { content: markdownAstToRichTextDoc(md) } : {}),
  };
}

function subheading(title: string, md?: string): LeafContentBlock {
  const nodes = [heading(3, title), ...(md ? markdownAstToRichTextDoc(md).content : [])];
  return { type: "TEXT", align: "left", content: { type: "doc", content: nodes } };
}

function callout(tone: "INFO" | "WARNING" | "SUPPORT", title: string, md: string): LeafContentBlock {
  return { type: "CALLOUT", tone, titleContent: plainTextToRichTextDoc(title), content: markdownAstToRichTextDoc(md) };
}

function checklist(title: string | undefined, items: string[]): LeafContentBlock {
  return title ? { type: "CHECKLIST", title, items } : { type: "CHECKLIST", items };
}

function support(title: string | undefined, md: string): LeafContentBlock {
  return {
    type: "SUPPORT_BOX",
    ...(title ? { titleContent: plainTextToRichTextDoc(title) } : {}),
    content: markdownAstToRichTextDoc(md),
    contactLabel: "Escribir por WhatsApp",
    contactUrl: STUDY_WHATSAPP_URL,
  };
}

/** The document's two-line closing; the Markdown subset has no line break, so two paragraphs. */
function signoff(first: string, second: string): LeafContentBlock {
  return text(`*${first}*\n\n*${second}*`);
}

/**
 * Instructions on the left, the clip on the right (D-179): 60/40 unless said
 * otherwise, lined up on their middles. On a phone the two stack, instructions
 * first.
 */
function row(left: LeafContentBlock[], right: LeafContentBlock[], split: [number, number] = [60, 40]): ContentBlock {
  return {
    type: "COLUMNS",
    verticalAlign: "center",
    columns: [
      { width: split[0], blocks: left },
      { width: split[1], blocks: right },
    ],
  };
}

export interface EquipmentPage {
  key: keyof typeof CLIPS_USED;
  title: string;
  body: ContentBlock[];
}

export function equipmentPages(clip: ClipLookup): EquipmentPage[] {
  /** `description` is what the clip shows, read out by screen readers. */
  const video = (id: string, description: string): LeafContentBlock => ({
    type: "VIDEO",
    ...clip(id),
    loop: true,
    caption: description,
    align: "left",
  });
  /**
   * A picture, shown whole: the IMAGE block is always 16:9, so each one is
   * already cut or framed to 16:9 (D-183, D-191).
   */
  const image = (id: string, alt: string): LeafContentBlock => ({
    type: "IMAGE",
    url: clip(id).url,
    alt,
    align: "left",
  });

  return [
    {
      key: "preparacion-vr",
      title: "Prepara tus gafas",
      body: [
        text(
          "Ya tienes el kit de Clear Light. Antes de tu primera sesión, comprueba el contenido, prepara un sitio cómodo y prueba las gafas. Puedes hacerlo a tu ritmo.",
        ),

        row(
          [
            section(
              "1. Comprueba qué hay en la caja",
              [
                "Coloca el contenido sobre una mesa y compáralo con esta lista.",
                "",
                "- Unas gafas Meta Quest 3 con una correa con batería y su estuche gris.",
                "- Dos mandos.",
                "- Un cable USB-C y un cargador de enchufe.",
                "- Dos pilas AA recargables de repuesto.",
                "- Un formulario de consentimiento informado para leer y firmar.",
                "",
                "Lee el formulario con calma antes de firmarlo. Guarda la hoja de firma para devolverla con el equipo. Si tienes dudas sobre el consentimiento, escríbenos.",
              ].join("\n"),
            ),
          ],
          [video("01", "Contenido del kit de Clear Light colocado junto a la caja de envío.")],
        ),
        callout(
          "WARNING",
          "Guarda la caja de envío, el estuche gris y las protecciones.",
          "Los necesitarás para devolver el equipo.",
        ),

        // Charging goes through the port at the back of the strap; clip 02
        // showed the cable in the headset itself, so this step has no clip
        // until there is a photo of that port (D-191).
        section("2. Carga las gafas y prepara los mandos"),
        subheading("Carga las gafas y la batería de la correa"),
        step(
          1,
          "Deja las gafas sobre una mesa, con el cable corto de la correa conectado al puerto USB-C del lateral izquierdo de las gafas.",
        ),
        step(
          2,
          "Conecta el cable de carga al puerto USB-C de la parte trasera de la correa.",
          "Enchufa el otro extremo al cargador de **18 W o más** y conecta el cargador a la corriente.",
        ),
        step(
          3,
          "Déjalas conectadas con tiempo antes de la sesión.",
          "Primero se cargan las gafas y después la batería de la correa. Para usar las gafas, retira el cable que va al enchufe y deja puesto el cable corto de la correa.",
        ),
        row(
          [
            subheading(
              "Comprueba las pilas de los mandos",
              "Cada mando funciona con una pila AA recargable. Comprueba que cada uno tiene la suya. En el paso 4 verás cómo identificar y probar los mandos.",
            ),
          ],
          [video("03", "Los dos mandos de las gafas.")],
        ),
        row(
          [
            callout(
              "INFO",
              "Si tienes que cambiar una pila AA",
              [
                "1. Pulsa el botón pequeño de la tapa, junto a la palanca del mando, y retira la tapa.",
                "2. Saca la pila descargada, guárdala para devolverla y coloca una de repuesto. Sigue las marcas del compartimento y orienta el extremo **+** hacia la base del mando.",
                "3. Coloca la tapa sobre sus guías y deslízala hacia la parte superior del mando hasta que encaje. Prueba el mando de nuevo.",
              ].join("\n"),
            ),
          ],
          [
            video(
              "04",
              "Unas manos pulsan el botón de la tapa del mando, la retiran, cambian la pila AA y vuelven a deslizar la tapa hasta que encaja.",
            ),
          ],
        ),

        row(
          [
            section(
              "3. Prepara tu espacio",
              [
                "Busca un lugar **tranquilo y bien iluminado**. Si puedes, avisa a quienes estén contigo de que vas a necesitar un rato sin interrupciones.",
                "",
                "Siéntate en una silla estable. Desde ella, mueve los brazos despacio y comprueba que tienes espacio libre a ambos lados y delante de ti. Aparta cualquier objeto que puedas golpear con la mano o con el mando. Durante la sesión, permanece sentado.",
              ].join("\n"),
            ),
          ],
          [video("05", "Una persona sentada en una silla con las gafas puestas: lugar tranquilo, espacio para los brazos y buena iluminación.")],
        ),

        row(
          [
            section(
              "4. Enciende las gafas y prueba el gatillo",
              "Mantén pulsado unos segundos el botón redondo del lateral izquierdo, debajo del puerto USB-C.",
            ),
          ],
          [video("06", "El botón de encendido en el lateral izquierdo de las gafas.")],
        ),
        // Which hand holds which controller is said in the text, not only in
        // the picture, so it reads on a phone too.
        row(
          [
            subheading(
              "Identifica y sujeta los mandos",
              [
                "Fíjate en las letras de los botones de arriba. El mando **X/Y** va en la **mano izquierda** y el mando **A/B** en la **mano derecha**.",
                "",
                "Sujeta cada mando por el mango, con los botones hacia arriba. Cuando vayas a usarlos, pasa las correas por las muñecas.",
              ].join("\n"),
            ),
          ],
          [
            image(
              "mandos",
              "Cómo sujetar ambos mandos por el mango, con los botones hacia arriba y las correas en las muñecas. El mando X/Y se sostiene con la mano izquierda y el A/B con la derecha.",
            ),
          ],
          [50, 50],
        ),
        // Four numbered steps, each beside the scene of clip 07 that shows it.
        row(
          [
            subheading("Ponte las gafas y ajusta la correa"),
            step(
              1,
              "Despega la pestaña del velcro superior y deja la cinta un poco floja.",
              "Si necesitas más espacio, gira la rueda trasera hacia la izquierda.",
            ),
            step(
              2,
              "Siéntate y ponte las gafas con las dos manos.",
              "Coloca el apoyo trasero contra la parte de atrás de la cabeza.",
            ),
          ],
          [video("07a", "Una persona sentada se pone las gafas con las dos manos y apoya la parte trasera en la nuca.")],
        ),
        row(
          [
            step(
              3,
              "Gira la rueda trasera hacia la derecha para ajustar o hacia la izquierda para aflojar.",
              "Las gafas deben quedar firmes y cómodas.",
            ),
          ],
          [video("07b", "Vista desde atrás: una mano gira la rueda de la correa, en la parte de atrás de la cabeza.")],
        ),
        row(
          [
            step(
              4,
              "Levanta la pestaña del velcro superior, ajusta la longitud de la cinta y vuelve a pegarla para que la cinta sostenga parte del peso de las gafas.",
            ),
          ],
          [video("07c", "Una mano levanta la pestaña del velcro de la cinta superior y la vuelve a pegar.")],
        ),
        row(
          [
            subheading(
              "Selecciona con el gatillo",
              "Con las gafas encendidas, pulsa brevemente el **gatillo delantero** de cada mando para activarlo. Está justo debajo de la parte superior del mando y se pulsa con el índice.",
            ),
          ],
          [video("09", "El gatillo delantero del mando, justo debajo de la parte superior.")],
        ),
        row(
          [text("Para seleccionar una opción, apunta con el mando y pulsa el gatillo cuando el puntero esté sobre ella.")],
          [video("10", "Un dedo índice pulsa el gatillo delantero del mando.")],
        ),

        section(
          "5. Conéctate al Wi-Fi y abre Anuma XR",
          "Las gafas del estudio abren Anuma XR al encenderse. Si ya ves la pantalla de inicio y la conexión funciona, pasa al paso del sonido.",
        ),
        row(
          [
            step(
              1,
              "Abre la lista de redes",
              "Cuando aparezca **Sin conexión Wi-Fi**, apunta a **Elegir red Wi-Fi** y pulsa el gatillo.",
            ),
          ],
          [image("wifi1", "Aviso «Sin conexión Wi-Fi» con el cursor sobre el botón «Elegir red Wi-Fi».")],
          [50, 50],
        ),
        row(
          [step(2, "Selecciona tu red", "Busca el nombre de tu red en la lista, apunta a él y pulsa el gatillo.")],
          [image("wifi2", "Lista de redes Wi-Fi disponibles con el cursor apuntando a una de ellas.")],
          [50, 50],
        ),
        row(
          [
            step(
              3,
              "Escribe la contraseña",
              "Apunta a cada letra, número o símbolo del teclado y pulsa el gatillo para escribirlo.",
            ),
          ],
          [image("wifi3", "Teclado de las gafas con el campo de contraseña vacío.")],
          [50, 50],
        ),
        row(
          [
            step(
              4,
              "Pulsa «Conectar»",
              "Cuando hayas escrito la contraseña, apunta a **Conectar** y pulsa el gatillo. Espera unos segundos.",
            ),
          ],
          [image("wifi4", "Botón «Conectar» activo, con la contraseña enmascarada por la aplicación.")],
          [50, 50],
        ),
        row(
          [
            step(
              5,
              "Comprueba la conexión",
              "El aviso **Conectado a** y el indicador verde confirman que las gafas se han conectado a tu red.",
            ),
          ],
          [image("wifi5", "Confirmación de conexión con un indicador verde y el mensaje «Volviendo a Anuma».")],
          [50, 50],
        ),
        callout("INFO", "Anuma vuelve a abrirse.", "Ya puedes continuar con la experiencia."),
        text(
          [
            "Si la conexión se corta varias veces, prueba desde un sitio con mejor señal y vuelve a comprobar que tienes espacio para mover los brazos.",
            "",
            "Cuando llegues a la pantalla de las tres luces, sigue la indicación del equipo para tu sesión.",
          ].join("\n"),
        ),

        row(
          [
            section(
              "6. Comprueba el sonido",
              "Puedes usar los altavoces de las gafas o conectar tus auriculares antes de empezar. El control de volumen está en la parte inferior de las gafas. Pulsa **+** para subir el volumen y **−** para bajarlo. Comprueba que oyes con claridad y que el volumen te resulta cómodo.",
            ),
          ],
          [video("14", "El control de volumen en la parte inferior de las gafas.")],
        ),

        checklist("Antes de la sesión", [
          "Las gafas y la batería de la correa tienen carga, y los dos mandos responden.",
          "Tengo un asiento estable, luz suficiente y espacio para mover los brazos.",
          "Anuma XR se abre con mi conexión Wi-Fi.",
          "Oigo el sonido con claridad.",
        ]),

        support(
          "¿Necesitas ayuda?",
          `Si falta algo en la caja, las gafas no arrancan o te quedas en algún paso, responde a uno de nuestros mensajes de WhatsApp o escríbenos a ${MAIL}. Cuéntanos en qué paso estás y qué ves en las gafas.`,
        ),
        signoff("Nos vemos en la sesión,", "El equipo de Clear Light"),
      ],
    },

    {
      key: "preparacion-equipo",
      title: "Devuelve el equipo",
      body: [
        text(
          "Gracias por haber participado en Clear Light. El equipo del estudio te avisará de la fecha en que pasarán a recoger el equipo en la dirección acordada.",
        ),

        row(
          [
            section(
              "1. Apaga las gafas y reúne el equipo",
              "Apaga las gafas por completo y desconecta el cable de carga. Reúne estas piezas antes de cerrar la caja.",
            ),
            checklist(undefined, [
              "Las gafas Meta Quest 3 con su correa con batería.",
              "Los dos mandos.",
              "Todas las pilas AA recargables que recibiste, incluidas las que hayas cambiado y las de repuesto.",
              "El cable USB-C y el cargador.",
              "El estuche gris, la caja original y las protecciones.",
              "La hoja de firma del consentimiento informado, firmada.",
            ]),
          ],
          [video("15", "El botón de encendido en el lateral izquierdo de las gafas, para apagarlas.")],
        ),

        // Clip 17 covers steps 2 and 3 (case, then box); clip 18 the closing.
        row(
          [
            section(
              "2. Guarda las gafas en el estuche gris",
              "Coloca las gafas en el hueco del estuche y ciérralo con suavidad. Si cuesta cerrarlo, comprueba que la correa queda recogida dentro.",
            ),
            section(
              "3. Coloca el estuche dentro de la caja original",
              "Pon el estuche cerrado dentro de la **caja de cartón en la que recibiste el kit**. Guarda los mandos, las pilas recargables, el cable y el cargador con las protecciones con las que llegaron. Si tienes pilas fuera de los mandos, mételas en el envoltorio o estuche en que las recibiste.",
            ),
          ],
          [video("17", "Unas manos guardan las gafas en el estuche gris, lo cierran y lo colocan dentro de la caja de cartón.")],
        ),
        row(
          [
            text(
              "Coloca la **hoja de firma del consentimiento informado** encima del equipo para que sea fácil encontrarla. Repasa la lista y cierra la caja.",
            ),
          ],
          [video("18", "Unas manos cierran la caja de cartón con el estuche dentro.")],
        ),

        // The team sets the pickup date and tells the participant; there is
        // nothing to book on this page (D-191).
        section(
          "4. Revisa el aviso de recogida",
          "Te comunicaremos el día de la recogida. Si ese día no puedes estar en la dirección acordada, responde al mensaje cuanto antes para que podamos ajustar la fecha.",
        ),

        row(
          [
            section(
              "5. Ten la caja lista el día de la recogida",
              "Ten la caja cerrada y preparada para entregarla cuando pasen a recogerla. Desde allí la llevarán directamente al CiTIUS.",
            ),
          ],
          [video("20", "Una persona entrega la caja cerrada a otra.")],
        ),
        support(
          undefined,
          `Si falta alguna pieza o ya no tienes la caja original, avísanos antes de cerrarla. Puedes contactarnos por WhatsApp o en ${MAIL}.`,
        ),
        signoff("Gracias por cuidar el equipo,", "El equipo de Clear Light"),
      ],
    },
  ];
}
