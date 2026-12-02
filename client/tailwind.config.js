import daisyui from 'daisyui';

/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Poppins', 'system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [daisyui],
  daisyui: {
    themes: [
      {
        kemakom: {
          primary: '#426133',
          'primary-content': '#ffffff',
          secondary: '#9DB238',
          'secondary-content': '#093128',
          accent: '#F57B10',
          'accent-content': '#ffffff',
          neutral: '#093128',
          'neutral-content': '#F2F4E6',
          'base-100': '#ffffff',
          'base-200': '#F2F4E6',
          'base-300': '#E4E9CC',
          'base-content': '#1f2937',
          info: '#4F7A38',
          success: '#426133',
          warning: '#F1B821',
          error: '#dc2626',
        },
      },
    ],
  },
};
