// Coordenadas padrão de fallback (ajuste para o centro da sua cidade)
const COORD_PADRAO = {
  lat: -23.5505,
  lng: -46.6333
};

/**
 * Converte um endereço em { lat, lng } usando o Nominatim (OpenStreetMap).
 * Se não encontrar ou falhar, retorna coordenadas próximas ao centro padrão.
 */
export async function buscarCoordenadasPorEndereco(rua, bairro, cidadeUf = "") {
  const enderecoCompleto = [rua, bairro, cidadeUf, "Brasil"]
    .filter(Boolean)
    .join(", ");

  try {
    const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(enderecoCompleto)}`;

    const resposta = await fetch(url, {
      headers: {
        // O Nominatim recomenda identificar a aplicação
        "Accept": "application/json"
      }
    });

    if (!resposta.ok) {
      throw new Error(`HTTP ${resposta.status}`);
    }

    const resultados = await resposta.json();

    if (Array.isArray(resultados) && resultados.length > 0) {
      return {
        lat: parseFloat(resultados[0].lat),
        lng: parseFloat(resultados[0].lon),
        encontrado: true
      };
    }
  } catch (erro) {
    console.warn("Não foi possível geocodificar o endereço:", erro);
  }

  // Fallback com leve variação para não sobrepor pinos exatos
  return {
    lat: COORD_PADRAO.lat + (Math.random() - 0.5) * 0.015,
    lng: COORD_PADRAO.lng + (Math.random() - 0.5) * 0.015,
    encontrado: false
  };
}