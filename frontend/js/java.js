// Inicializar el mapa centrado en una coordenada por defecto
// Ejemplo de cómo debe llamarlo tu JS:
fetch('http://localhost:5001/verificar-duplicado', {
    method: 'POST',
    headers: {
        'Content-Type': 'application/json'
    },
    body: JSON.stringify({
        latitud: latitudSeleccionada,
        longitud: longitudSeleccionada,
        reportes_activos: [] // Aquí le pasas la lista que venga de tu base de datos o de Java
    })
})
.then(response => response.json())
.then(data => console.log(data));