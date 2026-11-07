import NextAuth from "next-auth";
import Google from "next-auth/providers/google";
import { getDatabase } from "@/lib/db";
import { assertRoleEmailAvailable } from "@/lib/role-email";

export const { handlers, auth, signIn, signOut } = NextAuth({
  providers: [
    Google({
      clientId: process.env.AUTH_GOOGLE_ID!,
      clientSecret: process.env.AUTH_GOOGLE_SECRET!,
    }),
  ],

  session: {
    strategy: "jwt",
  },

  callbacks: {
    async jwt({ token, account, user }) {
      if (account?.provider === "google") {
        const database = await getDatabase();

        const googleId = account.providerAccountId;
        const name = user.name || "PrintMitra User";
        const email = user.email || "";
        const image = user.image || null;

        await assertRoleEmailAvailable(email, "student", database);
        await database.execute(
          `INSERT INTO users (google_id, name, email, image)
           VALUES (?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE
             name = VALUES(name),
             email = VALUES(email),
             image = VALUES(image)`,
          [googleId, name, email, image]
        );

        const [rows] = await database.execute(
          "SELECT id, is_active FROM users WHERE google_id = ? LIMIT 1",
          [googleId]
        );

        const savedUsers = rows as Array<{ id: number | string; is_active: number | boolean }>;

        if (!savedUsers.length) {
          throw new Error("Could not create or retrieve user account.");
        }

        if (!Boolean(savedUsers[0].is_active)) {
          throw new Error("Your PrintMitra account has been suspended. Contact support.");
        }

        token.userId = String(savedUsers[0].id);
      }

      if (token.userId && account?.provider !== "google") {
        const database = await getDatabase();
        const [rows] = await database.execute(
          "SELECT is_active FROM users WHERE id = ? LIMIT 1",
          [token.userId]
        );
        const savedUsers = rows as Array<{ is_active: number | boolean }>;
        token.accountActive = savedUsers.length > 0 && Boolean(savedUsers[0].is_active);
      } else if (account?.provider === "google") {
        token.accountActive = true;
      }

      return token;
    },

    async session({ session, token }) {
      if (session.user && token.userId) {
        session.user.id = String(token.userId);
      }

      if (token.accountActive === false) {
        return {
          ...session,
          user: {
            ...session.user,
            id: "",
          },
        };
      }

      return session;
    },
  },
});