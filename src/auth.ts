import NextAuth from "next-auth";
import Google from "next-auth/providers/google";
import { getDatabase } from "@/lib/db";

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
          "SELECT id FROM users WHERE google_id = ? LIMIT 1",
          [googleId]
        );

        const savedUsers = rows as Array<{ id: number | string }>;

        if (!savedUsers.length) {
          throw new Error("Could not create or retrieve user account.");
        }

        token.userId = String(savedUsers[0].id);
      }

      return token;
    },

    async session({ session, token }) {
      if (session.user && token.userId) {
        session.user.id = String(token.userId);
      }

      return session;
    },
  },
});