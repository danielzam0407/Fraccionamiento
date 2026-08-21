import type { Classification } from "./classification";

/**
 * Triage por reglas: el plan B cuando el modelo no está disponible.
 *
 * No pretende ser tan bueno como Gemini Flash, y no lo es. Existe porque una
 * bandeja sin triage es una bandeja donde la queja de seguridad queda
 * enterrada entre publicidad, y eso no se puede permitir porque se agotó el
 * cupo del tier gratuito o porque la API de Gemini tuvo una mala tarde.
 *
 * **Lo que clasifica esto queda marcado como `rules` y se ve así en pantalla.**
 * Nunca se hace pasar por trabajo del modelo: quien lo lee tiene que saber que
 * lo decidió una lista de palabras, no un modelo que entendió el mensaje.
 *
 * Cuesta cero, no llama a nadie y corre en microsegundos, así que también sirve
 * de red cuando el presupuesto del mes se agota a media tarde.
 */
type Señal = { patron: RegExp; peso: number; etiqueta: string };

/**
 * Las señales están en español de México y con las faltas de ortografía y los
 * acentos ausentes con que la gente escribe por WhatsApp. Un `\b` de más y
 * "cuota" sin acento deja de contar.
 */
const QUEJA: Señal[] = [
  { patron: /\bfuga\b|\bse (inund|tap)/i, peso: 3, etiqueta: "fuga o inundación" },
  { patron: /\bno (prende|funciona|sirve|jala)\b/i, peso: 3, etiqueta: "algo no funciona" },
  { patron: /\bdescompuest[oa]\b|\broto\b|\bdañad[oa]\b/i, peso: 3, etiqueta: "descompuesto" },
  { patron: /\bruido\b|\bmúsica (alta|fuerte)\b|\bescándalo\b/i, peso: 2, etiqueta: "ruido" },
  { patron: /\binsegur[oa]\b|\brobaron?\b|\bvandalismo\b|\bse metió alguien\b/i, peso: 4, etiqueta: "seguridad" },
  { patron: /\basalt[oó]\b|\bemergencia\b|\bauxilio\b/i, peso: 4, etiqueta: "urgencia de seguridad" },
  { patron: /\bqueja\b|\breclam/i, peso: 3, etiqueta: "queja" },
  { patron: /\botra vez\b|\bya van\b|\bnuevamente\b/i, peso: 2, etiqueta: "otra vez" },
  { patron: /\bp[eé]sim[oa]\b|\bmal[ií]sim[oa]\b|\bpor tercera vez\b/i, peso: 3, etiqueta: "molestia" },
  { patron: /nadie (me |nos )?(contesta|responde|hace caso)/i, peso: 3, etiqueta: "nadie contesta" },
  { patron: /\bvecino\b.*\b(molest|problema)/i, peso: 2, etiqueta: "problema con vecino" },
];

const REGLAMENTO: Señal[] = [
  { patron: /\breglamento\b/i, peso: 3, etiqueta: "reglamento" },
  { patron: /\bse permite\b|\bestá permitido\b|\bpuedo tener\b|\bpuedo poner\b/i, peso: 3, etiqueta: "qué se permite" },
  { patron: /\bmascota\b|\bperro\b|\bgato\b/i, peso: 2, etiqueta: "mascotas" },
  { patron: /\bhorario\b.*\b(alberca|salón|área|gimnasio|acceso)\b/i, peso: 2, etiqueta: "horario de amenidad" },
  { patron: /\bregla(s)? de\b|\bnorma(s)?\b/i, peso: 2, etiqueta: "reglas" },
  { patron: /\bobra\b|\bremodelaci[oó]n\b|\bconstrucci[oó]n\b/i, peso: 1, etiqueta: "obras" },
];

const CUOTA: Señal[] = [
  { patron: /\bcuota(s)?\b/i, peso: 3, etiqueta: "cuota" },
  { patron: /\badeud[oa]\b|\bcu[aá]nto debo\b|\bmi saldo\b/i, peso: 3, etiqueta: "adeudo" },
  { patron: /\bcu[aá]ndo se paga\b|\bfecha (límite|de pago)\b/i, peso: 2, etiqueta: "fecha de pago" },
  { patron: /\brecibo\b|\bestado de cuenta\b|\bcomprobante\b/i, peso: 2, etiqueta: "recibo" },
  { patron: /\bmantenimiento mensual\b|\bcuota de mantenimiento\b/i, peso: 3, etiqueta: "mantenimiento" },
  { patron: /\bc[oó]mo (le hago para )?pagar\b|\bd[oó]nde pago\b/i, peso: 2, etiqueta: "cómo pagar" },
];

const VISITA: Señal[] = [
  { patron: /\bmi visita\b|\bun invitado\b|\buna visita\b/i, peso: 3, etiqueta: "visita" },
  { patron: /\bva a (venir|llegar|pasar)\b|\bpuede pasar\b|\bva a recoger\b/i, peso: 3, etiqueta: "va a venir" },
  { patron: /\bautoriz[ae](r|n)?\b.*\b(visita|entrada|acceso)\b/i, peso: 3, etiqueta: "autorizar acceso" },
  { patron: /\bagend[ae]r?\b.*\bvisita\b|\bc[oó]digo de acceso\b/i, peso: 3, etiqueta: "agendar visita" },
  { patron: /\ben la caseta\b|\bel guardia\b/i, peso: 1, etiqueta: "caseta" },
];

const SPAM: Señal[] = [
  { patron: /gana(r)? dinero|dinero (f[aá]cil|desde casa)/i, peso: 4, etiqueta: "gana dinero" },
  { patron: /\bclick aqu[ií]\b|\bhaz clic\b|\bda click\b/i, peso: 4, etiqueta: "click aquí" },
  { patron: /[uú]ltima oportunidad|oferta (irrepetible|[uú]nica)/i, peso: 4, etiqueta: "urgencia falsa" },
  { patron: /\bpremio\b|\bganaste\b|\bfelicidades[,!]? ha(s)? sido seleccionad/i, peso: 4, etiqueta: "premio" },
  { patron: /duplica tus (ventas|ingresos)|multiplica tu/i, peso: 3, etiqueta: "promesa de ventas" },
  { patron: /\bcripto|\bbitcoin\b|\bforex\b|\binversi[oó]n garantizada\b/i, peso: 3, etiqueta: "inversión" },
  { patron: /trabaj[ao] desde casa|home office garantizado/i, peso: 3, etiqueta: "trabajo desde casa" },
  { patron: /!{3,}/, peso: 2, etiqueta: "signos de más" },
];

/** Qué proporción del mensaje viene GRITADA. Buena señal de publicidad. */
function proporcionMayusculas(texto: string): number {
  const letras = texto.replace(/[^a-záéíóúñA-ZÁÉÍÓÚÑ]/g, "");
  if (letras.length < 12) return 0;
  const mayusculas = letras.replace(/[^A-ZÁÉÍÓÚÑ]/g, "").length;
  return mayusculas / letras.length;
}

function puntuar(texto: string, señales: Señal[]) {
  let total = 0;
  const encontradas: string[] = [];
  for (const señal of señales) {
    if (señal.patron.test(texto)) {
      total += señal.peso;
      encontradas.push(señal.etiqueta);
    }
  }
  return { total, encontradas };
}

const RESPUESTAS: Record<Classification["category"], string> = {
  // Ninguna promete montos, fechas ni códigos de acceso: es lo único que este
  // triage no se puede permitir, porque nadie leyó el mensaje de verdad.
  complaint:
    "Buen día. Gracias por avisarnos y una disculpa por la molestia. Ya lo estamos revisando y le damos seguimiento en cuanto tengamos novedades.",
  rule_question:
    "Buen día. Gracias por su pregunta. Permítanos confirmar lo que dice el reglamento y le respondemos con el detalle.",
  dues_question:
    "Buen día. Con gusto le confirmamos su situación de cuotas; permítanos revisar su cuenta y le respondemos con el detalle exacto.",
  visit_request:
    "Buen día. Recibimos su solicitud de visita. En cuanto quede agendada le confirmamos fecha y código de acceso.",
  spam: "",
  other:
    "Buen día. Ya recibimos su mensaje y lo estamos revisando. Le respondemos en breve.",
};

/**
 * Clasifica sin modelo.
 *
 * La confianza que devuelve es deliberadamente modesta: arriba de 0.6 solo
 * cuando hay varias señales de la misma categoría y ninguna que la contradiga.
 * Por debajo de ese piso, el mensaje se queda esperando a una persona
 * (`CONFIDENCE_FLOOR` en `classification.ts`), que es exactamente donde debe
 * quedarse cuando quien decidió fue una lista de palabras.
 */
export function triageByRules(message: {
  channel: string;
  sender: string;
  body: string;
}): Classification {
  const texto = message.body;

  const queja = puntuar(texto, QUEJA);
  const reglamento = puntuar(texto, REGLAMENTO);
  const cuota = puntuar(texto, CUOTA);
  const visita = puntuar(texto, VISITA);
  const spam = puntuar(texto, SPAM);

  if (proporcionMayusculas(texto) > 0.6) {
    spam.total += 3;
    spam.encontradas.push("todo en mayúsculas");
  }

  const candidatos = [
    { category: "spam" as const, ...spam },
    { category: "complaint" as const, ...queja },
    { category: "visit_request" as const, ...visita },
    { category: "dues_question" as const, ...cuota },
    { category: "rule_question" as const, ...reglamento },
  ].sort((a, b) => b.total - a.total);

  const primero = candidatos[0];

  if (primero.total === 0) {
    return {
      category: "other",
      reason: "Ninguna señal clara de queja, reglamento, cuota, visita ni publicidad.",
      suggestedReply: RESPUESTAS.other,
      // Nunca se autoclasifica: "no sé qué es esto" lo tiene que ver alguien.
      confidence: 0.3,
    };
  }

  // Dos factores, y el segundo es el que importa:
  //
  //   · cuánta señal hay a favor (con tope: veinte coincidencias no saben más
  //     que ocho, solo repiten);
  //   · qué proporción de toda la señal del mensaje apunta a ese lado.
  //
  // Lo segundo **multiplica**, no suma. Un mensaje que se queja del ruido y de
  // pasada pregunta por su cuota reparte su señal entre dos categorías, y ahí
  // es exactamente donde una lista de palabras se equivoca: la confianza se
  // cae sola por debajo del piso y lo acaba viendo una persona.
  const señalTotal = candidatos.reduce((suma, c) => suma + c.total, 0);
  const dominancia = primero.total / señalTotal;
  const fuerza = 0.3 + Math.min(primero.total, 8) * 0.055;

  const confianza = Math.min(0.75, fuerza * dominancia);

  return {
    category: primero.category,
    reason: `Señales encontradas: ${primero.encontradas.join(", ")}.`,
    suggestedReply: RESPUESTAS[primero.category],
    confidence: Number(confianza.toFixed(2)),
  };
}
