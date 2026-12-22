import { describe, expect, it } from "vitest";
import { permiteRoles, puede, puedeIniciarComo, rolesDe, rolParaModo, tieneAcceso } from "../src/auth";

const operadorPatrullero = { rol: "operador" as const, rolesExtra: ["patrullero" as const] };

describe("doble rol", () => {
  it("suma los roles, del de más alcance al de menos", () => {
    expect(rolesDe(operadorPatrullero)).toEqual(["operador", "patrullero"]);
    expect(rolesDe({ rol: "patrullero" })).toEqual(["patrullero"]);
  });

  it("puede entrar a la Central y a la app del patrullero", () => {
    const r = rolesDe(operadorPatrullero);
    expect(puedeIniciarComo(r, "central")).toBe(true);
    expect(puedeIniciarComo(r, "patrulla")).toBe(true);
    expect(puedeIniciarComo("operador", "patrulla")).toBe(false);
    expect(permiteRoles(r, ["patrullero"])).toBe(true);
    expect(tieneAcceso(r, "halcones")).toBe(true);
  });

  it("en cada módulo trabaja con el rol que corresponde", () => {
    expect(rolParaModo(operadorPatrullero, "patrulla")).toBe("patrullero");
    expect(rolParaModo(operadorPatrullero, "central")).toBe("operador");
    expect(rolParaModo({ rol: "supervisor", rolesExtra: ["analista"] }, null)).toBe("supervisor");
  });

  it("los permisos se suman: un patrullero con rol de operador puede despachar", () => {
    expect(puede("patrullero", "despachar")).toBe(false);
    expect(puede(["patrullero", "operador"], "despachar")).toBe(true);
  });
});
