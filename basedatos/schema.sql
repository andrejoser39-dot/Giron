CREATE TABLE entidades (
    id INT AUTO_INCREMENT PRIMARY KEY,
    nombre VARCHAR(100) NOT NULL UNIQUE
);

CREATE TABLE categorias (
    id INT AUTO_INCREMENT PRIMARY KEY,
    nombre VARCHAR(100) NOT NULL UNIQUE,
    entidad_id INT NOT NULL,
    FOREIGN KEY (entidad_id) REFERENCES entidades(id)
);

CREATE TABLE usuarios (
    id INT AUTO_INCREMENT PRIMARY KEY,
    nombre VARCHAR(100) NOT NULL,
    email VARCHAR(120) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    rol ENUM('ciudadano', 'entidad', 'admin') NOT NULL DEFAULT 'ciudadano',
    creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE reportes (
    id INT AUTO_INCREMENT PRIMARY KEY,
    codigo_seguimiento VARCHAR(20) NOT NULL UNIQUE,
    usuario_id INT NULL,
    categoria_id INT NOT NULL,
    entidad_id INT NOT NULL,
    reporte_padre_id INT NULL,
    apoyos INT NOT NULL DEFAULT 1,
    descripcion TEXT NOT NULL,
    latitud DECIMAL(10, 8) NOT NULL,
    longitud DECIMAL(11, 8) NOT NULL,
    foto_url VARCHAR(255) NULL,
    estado ENUM('Recibido', 'En revisión', 'En reparación', 'Solucionado') NOT NULL DEFAULT 'Recibido',
    creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    actualizado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE SET NULL,
    FOREIGN KEY (categoria_id) REFERENCES categorias(id),
    FOREIGN KEY (entidad_id) REFERENCES entidades(id),
    FOREIGN KEY (reporte_padre_id) REFERENCES reportes(id) ON DELETE SET NULL
);