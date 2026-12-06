import { Client } from "ldapts";
import type { Role } from "@prisma/client";

const ROLE_MAP: Array<[string, Role]> = [
  ["admin", "ADMIN"],
  ["operator", "OPERATOR"],
];

export type LdapAuthResult =
  | { ok: true; username: string; fullName: string; role: Role }
  | { ok: false; reason: "disabled" | "not_found" | "invalid_credentials" | "no_access"; username?: string };

function escapeFilter(val: string): string {
  return val.replace(/[\\*()\0]/g, (c) => "\\" + c.charCodeAt(0).toString(16).padStart(2, "0"));
}

function firstStr(val: unknown): string {
  if (Array.isArray(val)) return val.length ? String(val[0]) : "";
  return val != null ? String(val) : "";
}

export function isLdapEnabled(): boolean {
  return Boolean((process.env.LDAP_URL || "").trim());
}

export async function authenticateLdap(username: string, password: string): Promise<LdapAuthResult> {
  const url = (process.env.LDAP_URL || "").trim();
  if (!url || !username.trim() || !password || password.length > 128) {
    return { ok: false, reason: url ? "invalid_credentials" : "disabled" };
  }

  const baseDn = (process.env.LDAP_BASE_DN || "dc=ptamgirimenang,dc=com").trim();
  const userDn = (process.env.LDAP_USER_DN || baseDn).trim();
  const appGroupDn = (process.env.LDAP_APP_GROUP_DN || `ou=livecctv,ou=apps,ou=groups,${baseDn}`).trim();
  const bindDn = (process.env.LDAP_BIND_DN || "").trim();
  const bindPassword = process.env.LDAP_BIND_PASSWORD || "";
  const rejectUnauthorized = !["0", "false", "no"].includes(
    String(process.env.LDAP_TLS_REJECT_UNAUTHORIZED || "true").trim().toLowerCase()
  );

  const cleanUser = username.trim();
  const client = new Client({
    url,
    timeout: 5000,
    connectTimeout: 5000,
    tlsOptions: url.toLowerCase().startsWith("ldaps://") ? { rejectUnauthorized } : undefined,
  });

  try {
    if (bindDn) {
      await client.bind(bindDn, bindPassword);
    }

    const esc = escapeFilter(cleanUser);
    const { searchEntries } = await client.search(userDn, {
      scope: "sub",
      filter: `(&(objectClass=posixAccount)(|(uid=${esc})(employeeNumber=${esc})))`,
      attributes: ["dn", "uid", "cn", "displayName"],
    });
    if (!searchEntries.length) {
      return { ok: false, reason: "not_found" };
    }

    const entry = searchEntries[0];
    const uid = firstStr(entry.uid) || cleanUser;
    const fullName = (firstStr(entry.displayName) || firstStr(entry.cn) || uid).slice(0, 100);

    try {
      await client.bind(entry.dn, password);
    } catch {
      return { ok: false, reason: "invalid_credentials" };
    }

    let groups = new Set<string>();
    try {
      const { searchEntries: groupEntries } = await client.search(appGroupDn, {
        scope: "sub",
        filter: `(&(objectClass=posixGroup)(memberUid=${escapeFilter(uid)}))`,
        attributes: ["cn"],
      });
      groups = new Set(groupEntries.map((g) => firstStr(g.cn).toLowerCase()));
    } catch {
      groups = new Set();
    }

    const matched = ROLE_MAP.find(([ldapName]) => groups.has(ldapName));
    if (!matched) {
      return { ok: false, reason: "no_access", username: uid };
    }

    return { ok: true, username: uid, fullName, role: matched[1] };
  } finally {
    await client.unbind().catch(() => {});
  }
}
