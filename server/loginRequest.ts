export type LoginResult = {
  status: number;
  setCookie: string;
  cookie: string;
  body: unknown;
};

function setCookieHeader(headers: Headers): string {
  const withList = headers as Headers & { getSetCookie?: () => string[] };

  if (typeof withList.getSetCookie === "function") {
    return withList.getSetCookie()[0] ?? "";
  }

  return headers.get("set-cookie") ?? "";
}

export async function loginRequest(
  baseUrl: string,
  login: string,
  password: string,
): Promise<LoginResult> {
  const response = await fetch(`${baseUrl}/api/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ login, password }),
  });
  const setCookie = setCookieHeader(response.headers);
  let body: unknown = null;

  try {
    body = await response.json();
  } catch {
    body = null;
  }

  return {
    status: response.status,
    setCookie,
    cookie: setCookie.split(";")[0] ?? "",
    body,
  };
}
