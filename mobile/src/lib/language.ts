import AsyncStorage from '@react-native-async-storage/async-storage';

export type Language = 'taglish' | 'english';
const KEY = 'direk_language';
export async function getLanguage(): Promise<Language> {
  return (await AsyncStorage.getItem(KEY)) === 'english' ? 'english' : 'taglish';
}
export const setLanguage = (l: Language) => AsyncStorage.setItem(KEY, l);
