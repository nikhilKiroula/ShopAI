const ACCESS_TOKEN_MAX_AGE = 15 * 60 * 1000;
const REFRESH_TOKEN_MAX_AGE = 7 * 24 * 60 * 60 * 1000;

const baseCookieOptions = {
  httpOnly: true,
  secure: true,
  sameSite: "none",
};

const accessCookieOptions = {
  ...baseCookieOptions,
  maxAge: ACCESS_TOKEN_MAX_AGE,
};

const refreshCookieOptions = {
  ...baseCookieOptions,
  maxAge: REFRESH_TOKEN_MAX_AGE,
};

export { baseCookieOptions, accessCookieOptions, refreshCookieOptions };
