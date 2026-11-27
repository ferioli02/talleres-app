import { Redirect } from 'expo-router';

// Reemplaza el mapa de rutas que Expo Router muestra por defecto.
export default function Sitemap() {
  return <Redirect href="/" />;
}
