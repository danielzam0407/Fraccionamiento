import { sessionMutation } from "./lib/principal";
import { digitsOf } from "./residents";
import { audit } from "./lib/audit";

/**
 * Datos de ejemplo, para que una demo no arranque en blanco.
 *
 * Se cargan dentro del espacio de quien lo pide y solo si ese espacio está
 * vacío: nunca encima de datos reales de un fraccionamiento.
 */
const HOUSES = [
  { address: "Privada Roble 12", section: "Sección Norte" },
  { address: "Manzana 3, Casa 8", section: "Sección Sur" },
  { address: "Privada Encino 4", section: "Sección Norte" },
];

const RESIDENTS = [
  {
    house: 0,
    name: "Marisol Ibarra",
    phone: "+52 477 123 4567",
    email: "marisol.ibarra@correo.mx",
    notes: "Presidenta de la mesa directiva.",
  },
  {
    house: 1,
    name: "Rodrigo Peña",
    phone: "+52 55 8899 1122",
    notes: "Reportó fuga en el jardín trasero en julio.",
  },
  {
    house: 2,
    name: "Ana Torres",
    phone: "+52 33 4455 6677",
    notes: "Pide reglamento de mascotas seguido.",
  },
];

const MESSAGES = [
  {
    channel: "whatsapp" as const,
    sender: "+52 33 4455 6677",
    body: "Buenas, ¿el reglamento permite tener dos perros en la casa? Quiero adoptar otro.",
  },
  {
    channel: "whatsapp" as const,
    sender: "+52 55 8899 1122",
    body: "Otra vez se está saliendo agua del jardín de la casa de junto, ya es la tercera vez este mes y nadie viene a revisar.",
  },
  {
    channel: "web" as const,
    sender: "sin-registro@correo.com",
    body: "Mi cuñado va a venir el sábado como a las 5, ¿le pueden dejar pasado el código de acceso?",
  },
  {
    channel: "web" as const,
    sender: "promos@nodeberia.com",
    body: "GANA DINERO DESDE CASA!!! Da click aquí para tu premio",
  },
];

export const load = sessionMutation({
  args: {},
  handler: async (ctx) => {
    const orgId = ctx.principal.orgId;

    const existing = await ctx.db
      .query("houses")
      .withIndex("by_org", (q) => q.eq("orgId", orgId))
      .first();
    if (existing !== null) return { created: false as const };

    const houseIds = [];
    for (const house of HOUSES) {
      houseIds.push(
        await ctx.db.insert("houses", {
          orgId,
          ...house,
          createdBy: ctx.principal.actor.id,
        }),
      );
    }

    for (const resident of RESIDENTS) {
      const { house, ...rest } = resident;
      await ctx.db.insert("residents", {
        orgId,
        ...rest,
        phoneDigits: digitsOf(resident.phone),
        houseId: houseIds[house],
        createdBy: ctx.principal.actor.id,
      });
    }

    for (const message of MESSAGES) {
      await ctx.db.insert("messages", { orgId, ...message, status: "new" });
    }

    await audit(ctx, ctx.principal, { action: "workspace.seed" });
    return { created: true as const };
  },
});
