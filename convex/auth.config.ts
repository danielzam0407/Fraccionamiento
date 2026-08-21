// Le dice a Convex que confíe en los JWT que emite Clerk.
// CLERK_JWT_ISSUER_DOMAIN se configura en el panel de Convex (Settings →
// Environment Variables), no en el .env local: lo lee el backend de Convex.
const authConfig = {
  providers: [
    {
      domain: process.env.CLERK_JWT_ISSUER_DOMAIN,
      applicationID: "convex",
    },
  ],
};

export default authConfig;
