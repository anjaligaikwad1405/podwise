import type { Role } from "@/lib/access";

declare module "next-auth" {
  interface User {
    id: string;
    role: Role;
    isActive: boolean;
  }

  interface Session {
    user: {
      id: string;
      name?: string | null;
      email?: string | null;
      image?: string | null;
      role: Role;
      isActive: boolean;
      disabled?: boolean;
    };
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    id?: string;
    role?: Role;
    isActive?: boolean;
    disabled?: boolean;
  }
}
