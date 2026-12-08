import { createContext, useContext, useEffect, useState } from "react";

import {
  getProfile,
  logoutUser,
} from "../services/auth.service.js";
import { AUTH_EXPIRED_EVENT } from "../services/api.service.js";

const AuthContext = createContext();

const USER_KEY = "shopai-user";

const readSavedUser = () => {
  try {
    const savedUser = localStorage.getItem(USER_KEY);

    return savedUser ? JSON.parse(savedUser) : null;
  } catch {
    // Corrupted or unavailable storage must never crash the whole app
    return null;
  }
};

const saveUser = (user) => {
  try {
    if (user) {
      localStorage.setItem(USER_KEY, JSON.stringify(user));
    } else {
      localStorage.removeItem(USER_KEY);
    }
  } catch {
    // Storage is only a convenience cache; ignore failures
  }
};

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(readSavedUser);

  const [isLoading, setIsLoading] = useState(true);

  // Check logged-in user when app starts
  useEffect(() => {
    const checkAuth = async () => {
      try {
        const response = await getProfile();

        const currentUser = response.data;

        setUser(currentUser);
        saveUser(currentUser);
      } catch {
        setUser(null);
        saveUser(null);
      } finally {
        setIsLoading(false);
      }
    };

    checkAuth();
  }, []);

  // The API client could not refresh the session: treat the user as logged out
  useEffect(() => {
    const handleExpired = () => {
      setUser(null);
      saveUser(null);
    };

    window.addEventListener(AUTH_EXPIRED_EVENT, handleExpired);

    return () => window.removeEventListener(AUTH_EXPIRED_EVENT, handleExpired);
  }, []);

  // Login
  const login = (userData) => {
    setUser(userData);
    saveUser(userData);
  };

  // Logout
  const logout = async () => {
    try {
      await logoutUser();
    } catch (error) {
      console.error("Logout error:", error);
    } finally {
      setUser(null);
      saveUser(null);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        login,
        logout,
        isAuthenticated: !!user,
        isLoading,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

// eslint-disable-next-line react-refresh/only-export-components
export const useAuth = () => useContext(AuthContext);
