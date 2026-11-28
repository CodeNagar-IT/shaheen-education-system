import { getServerSession, type NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/db";
import { landingFor, ROLE_LABELS, type Role } from "@/lib/rbac";

export const authOptions: NextAuthOptions = {
  secret: process.env.NEXTAUTH_SECRET,
  session: { strategy: "jwt", maxAge: 60 * 60 * 12 },
  pages: { signIn: "/login" },
  providers: [
    CredentialsProvider({
      name: "Credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials) {
        const email = credentials?.email?.trim().toLowerCase();
        const password = credentials?.password;
        if (!email || !password) return null;

        let user;
        try {
          user = await prisma.user.findUnique({
            where: { email },
            include: { branch: true, student: true },
          });
        } catch (error) {
          console.error("[auth] Database error during sign-in:", error);
          throw new Error("AUTH_DB_ERROR");
        }

        if (!user || !user.active || !user.password) return null;
        const valid = await bcrypt.compare(password, user.password);
        if (!valid) return null;
        return {
          id: user.id,
          name: user.name,
          email: user.email,
          image: user.image,
          role: user.role,
          branchId: user.branchId,
          branchName: user.branch?.name ?? null,
          studentId: user.studentId,
        };
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        const typed = user as {
          role?: string;
          branchId?: string | null;
          branchName?: string | null;
          studentId?: string | null;
        };
        token.role = typed.role;
        token.branchId = typed.branchId ?? null;
        token.branchName = typed.branchName ?? null;
        token.studentId = typed.studentId ?? null;
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        session.user.id = token.sub ?? "";
        session.user.role = (token.role as string) ?? "";
        session.user.branchId = (token.branchId as string | null) ?? null;
        session.user.branchName = (token.branchName as string | null) ?? null;
        session.user.studentId = (token.studentId as string | null) ?? null;
      }
      return session;
    },
    async redirect({ url, baseUrl }) {
      // Relative callbacks are honoured; otherwise fall back to the role landing page.
      if (url.startsWith("/")) return `${baseUrl}${url}`;
      if (url.startsWith(baseUrl)) return url;
      return baseUrl;
    },
  },
};

export function getSession() {
  return getServerSession(authOptions);
}

export function canManageBranch(role: string) {
  return role === "SUPER_ADMIN" || role === "PRINCIPAL" || role === "BRANCH_ADMIN";
}

export function isStaff(role: string) {
  return ["SUPER_ADMIN", "PRINCIPAL", "BRANCH_ADMIN", "ACCOUNTANT", "TEACHER"].includes(role);
}

export function roleLabel(role: string) {
  return ROLE_LABELS[role as Role] ?? role;
}

export { landingFor };
