import { Request, Response } from "express";
import crypto from "crypto";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { z } from "zod";
import { prisma } from "../lib/prisma";
import { env } from "../config/env";
import { ApiError } from "../middleware/errorHandler";
import { authenticateLdap, isLdapEnabled } from "../lib/ldapAuth";

const loginSchema = z.object({
  username: z.string().min(1),
  password: z.string().min(1),
});

export async function login(req: Request, res: Response) {
  const { username, password } = loginSchema.parse(req.body);

  let user = null;
  if (isLdapEnabled()) {
    let resLdap;
    try {
      resLdap = await authenticateLdap(username, password);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      throw new ApiError(503, `Layanan LDAP tidak dapat dihubungi (${msg})`);
    }
    if (resLdap.ok) {
      const existing = await prisma.user.findUnique({ where: { username: resLdap.username } });
      if (existing) {
        if (!existing.isActive) {
          throw new ApiError(403, "Akun Anda dinonaktifkan di LiveView CCTV");
        }
        user =
          existing.fullName !== resLdap.fullName || existing.role !== resLdap.role
            ? await prisma.user.update({
                where: { id: existing.id },
                data: { fullName: resLdap.fullName, role: resLdap.role },
              })
            : existing;
      } else {
        const passwordHash = await bcrypt.hash(crypto.randomBytes(32).toString("hex"), 10);
        user = await prisma.user.create({
          data: {
            username: resLdap.username,
            fullName: resLdap.fullName,
            role: resLdap.role,
            passwordHash,
            isActive: true,
          },
        });
      }
    } else if (resLdap.reason === "no_access") {
      throw new ApiError(403, "Akun LDAP Anda valid, tetapi tidak memiliki izin mengakses LiveView CCTV");
    } else if (resLdap.reason === "not_found" || resLdap.reason === "disabled") {
      const local = await prisma.user.findUnique({ where: { username } });
      if (local && local.isActive && (await bcrypt.compare(password, local.passwordHash))) {
        user = local;
      }
    }
  } else {
    const local = await prisma.user.findUnique({ where: { username } });
    if (local && local.isActive && (await bcrypt.compare(password, local.passwordHash))) {
      user = local;
    }
  }

  if (!user) {
    throw new ApiError(401, "Username atau password salah");
  }

  const token = jwt.sign(
    { sub: user.id, username: user.username, role: user.role },
    env.jwtSecret,
    { expiresIn: env.jwtExpiresIn } as jwt.SignOptions
  );

  res.json({
    token,
    user: {
      id: user.id,
      username: user.username,
      fullName: user.fullName,
      role: user.role,
    },
  });
}

export async function me(req: Request, res: Response) {
  const user = await prisma.user.findUnique({ where: { id: req.user!.sub } });
  if (!user) throw new ApiError(404, "User tidak ditemukan");
  res.json({
    id: user.id,
    username: user.username,
    fullName: user.fullName,
    role: user.role,
  });
}

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(8, "Password baru minimal 8 karakter"),
});

export async function changePassword(req: Request, res: Response) {
  const { currentPassword, newPassword } = changePasswordSchema.parse(req.body);
  const user = await prisma.user.findUnique({ where: { id: req.user!.sub } });
  if (!user) throw new ApiError(404, "User tidak ditemukan");

  const valid = await bcrypt.compare(currentPassword, user.passwordHash);
  if (!valid) throw new ApiError(400, "Password saat ini salah");

  const passwordHash = await bcrypt.hash(newPassword, 12);
  await prisma.user.update({ where: { id: user.id }, data: { passwordHash } });
  res.json({ message: "Password berhasil diubah" });
}
