import { Config } from 'tailwindcss';
import defaultTheme from 'tailwindcss/defaultTheme';
const tailwindConfig: Config = { darkMode:['class'], content:['src/**/*.{ts,tsx,css}','../../packages/ui/**/*.{ts,tsx}','../../packages/components/**/*.{ts,tsx}'], theme:{extend:{fontFamily:{sans:['var(--font-sans)',...defaultTheme.fontFamily.sans],serif:['var(--font-serif)',...defaultTheme.fontFamily.serif],mono:['var(--font-mono)',...defaultTheme.fontFamily.mono]}}}, plugins:[require('tailwindcss-animate'),require('@tailwindcss/typography')] };
export default tailwindConfig;