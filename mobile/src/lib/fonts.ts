// The 12 caption fonts, as loaded in the app (matches the files the worker renders with in assets/fonts).
import { Anton_400Regular } from '@expo-google-fonts/anton';
import { BebasNeue_400Regular } from '@expo-google-fonts/bebas-neue';
import { Caveat_700Bold } from '@expo-google-fonts/caveat';
import { DMSans_700Bold } from '@expo-google-fonts/dm-sans';
import { Inter_800ExtraBold } from '@expo-google-fonts/inter';
import { Lora_700Bold } from '@expo-google-fonts/lora';
import { Montserrat_800ExtraBold } from '@expo-google-fonts/montserrat';
import { Oswald_700Bold } from '@expo-google-fonts/oswald';
import { Pacifico_400Regular } from '@expo-google-fonts/pacifico';
import { PlayfairDisplay_700Bold } from '@expo-google-fonts/playfair-display';
import { Poppins_700Bold } from '@expo-google-fonts/poppins';
import { SpaceGrotesk_700Bold } from '@expo-google-fonts/space-grotesk';
import type { FontFamily } from './brandLogic';

export const CAPTION_FONT_FILES = {
  Anton_400Regular, BebasNeue_400Regular, Caveat_700Bold, DMSans_700Bold, Inter_800ExtraBold, Lora_700Bold, Montserrat_800ExtraBold,
  Oswald_700Bold, Pacifico_400Regular, PlayfairDisplay_700Bold, Poppins_700Bold, SpaceGrotesk_700Bold,
};

export const FONT_NAME: Record<FontFamily, string> = {
  Inter: 'Inter_800ExtraBold', Poppins: 'Poppins_700Bold', Montserrat: 'Montserrat_800ExtraBold', 'Bebas Neue': 'BebasNeue_400Regular',
  Anton: 'Anton_400Regular', Oswald: 'Oswald_700Bold', 'Playfair Display': 'PlayfairDisplay_700Bold', Lora: 'Lora_700Bold',
  Caveat: 'Caveat_700Bold', Pacifico: 'Pacifico_400Regular', 'Space Grotesk': 'SpaceGrotesk_700Bold', 'DM Sans': 'DMSans_700Bold',
};
