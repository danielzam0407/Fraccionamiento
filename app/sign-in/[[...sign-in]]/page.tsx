import { SignIn } from "@clerk/nextjs";

// Clerk redirige aquí cuando auth.protect() encuentra a alguien sin sesión.
// La ruta es catch-all porque Clerk usa subrutas para verificación y SSO.
export default function SignInPage() {
  return (
    <div className="flex justify-center py-10">
      <SignIn />
    </div>
  );
}
