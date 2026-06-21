from flask import Flask, request, jsonify
from flask_cors import CORS  # Evita bloqueos de seguridad con el frontend
import math
import sec  # Importación limpia (ambos archivos están en la misma carpeta)

app = Flask(__name__)
CORS(app)  # Activa CORS para todas las rutas

def calcular_distancia(lat1, lon1, lat2, lon2):
    # Radio de la Tierra en metros
    R = 6371000 
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    delta_phi = math.radians(lat2 - lat1)
    delta_lambda = math.radians(lon2 - lon1)
    
    a = math.sin(delta_phi/2)**2 + math.cos(phi1) * math.cos(phi2) * math.sin(delta_lambda/2)**2
    c = 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))
    
    return R * c  # Retorna la distancia en metros

@app.route('/verificar-duplicado', methods=['POST'])
def verificar_duplicado():
    data = request.json
    nueva_lat = data['latitud']
    nueva_lon = data['longitud']
    reportes_activos = data['reportes_activos']  # Lista traída desde Java/Base de Datos
    
    for reporte in reportes_activos:
        distancia = calcular_distancia(nueva_lat, nueva_lon, reporte['latitud'], reporte['longitud'])
        
        # Si está a menos de 20 metros, se considera un duplicado
        if distancia < 20.0:
            return jsonify({
                "es_duplicado": True, 
                "agrupar_en_ticket_id": reporte['id'],
                "mensaje": "Este problema ya fue reportado. Hemos sumado tu reporte como apoyo."
            })
            
    return jsonify({"es_duplicado": False})

if __name__ == '__main__':
    # Corre en el puerto 5001 para no chocar con el puerto por defecto de Java
    app.run(port=5001, debug=True)