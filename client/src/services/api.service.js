import axios from "axios";

// Set VITE_API_URL in client/.env (see .env.example). Local dev falls back to
// the local server; a production build falls back to the deployed API.
const API_URL =
    import.meta.env.VITE_API_URL ||
    (import.meta.env.DEV
        ? "http://localhost:5000/api"
        : "https://shopai-h4bb.onrender.com/api");

// Fired when the session cannot be recovered (refresh token missing/expired)
export const AUTH_EXPIRED_EVENT = "auth:expired";

const api = axios.create({
    baseURL: API_URL,
    withCredentials: true,
});

// Requests that must never trigger a token refresh
const NO_REFRESH_URLS = [
    "/auth/login",
    "/auth/register",
    "/auth/refresh-token",
    "/auth/forgot-password",
    "/auth/reset-password",
];

// All callers share one in-flight refresh request, so a burst of 401s only
// rotates the refresh token once.
let refreshPromise = null;

const refreshSession = () => {
    if (!refreshPromise) {
        refreshPromise = axios
            .post(`${API_URL}/auth/refresh-token`, null, {
                withCredentials: true,
            })
            .finally(() => {
                refreshPromise = null;
            });
    }

    return refreshPromise;
};

api.interceptors.response.use(
    (response) => response,
    async (error) => {
        const originalRequest = error.config;

        const shouldRefresh =
            error.response?.status === 401 &&
            originalRequest &&
            !originalRequest._retried &&
            !NO_REFRESH_URLS.some((url) => originalRequest.url?.startsWith(url));

        if (!shouldRefresh) {
            return Promise.reject(error);
        }

        originalRequest._retried = true;

        try {
            await refreshSession();
        } catch {
            window.dispatchEvent(new Event(AUTH_EXPIRED_EVENT));

            return Promise.reject(error);
        }

        // New cookies are set, so the original request can simply be repeated
        return api(originalRequest);
    }
);

export default api;
