import React, { createContext, useContext, useState, useEffect, useMemo } from 'react';
import { useColorScheme } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  ThemeMode,
  ThemeContextValue,
  THEME_STORAGE_KEY,
  resolveIsDark,
  resolveThemeColors,
  getToggledThemeMode,
  validateThemeMode,
} from './themeEngine';

export {
  ThemeMode,
  ThemeContextValue,
  THEME_STORAGE_KEY,
  resolveIsDark,
  resolveThemeColors,
  getToggledThemeMode,
  validateThemeMode,
};

const ThemeContext = createContext<ThemeContextValue | undefined>(undefined);

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const systemColorScheme = useColorScheme();
  const [themeMode, setThemeModeState] = useState<ThemeMode>('system');
  const [isLoaded, setIsLoaded] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(THEME_STORAGE_KEY)
      .then((saved) => {
        setThemeModeState(validateThemeMode(saved));
      })
      .catch(() => {})
      .finally(() => setIsLoaded(true));
  }, []);

  const setThemeMode = async (mode: ThemeMode) => {
    setThemeModeState(mode);
    try {
      await AsyncStorage.setItem(THEME_STORAGE_KEY, mode);
    } catch {}
  };

  const isDark = useMemo(
    () => resolveIsDark(themeMode, systemColorScheme),
    [themeMode, systemColorScheme]
  );

  const colors = useMemo(() => resolveThemeColors(isDark), [isDark]);

  const toggleTheme = async () => {
    const nextMode: ThemeMode = getToggledThemeMode(isDark);
    await setThemeMode(nextMode);
  };

  const value = useMemo(
    () => ({ themeMode, isDark, colors, setThemeMode, toggleTheme }),
    [themeMode, isDark, colors]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
};

export const useTheme = (): ThemeContextValue => {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return context;
};
