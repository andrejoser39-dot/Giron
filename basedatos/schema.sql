CREATE DATABASE IF NOT EXISTS giron_db
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE giron_db;

-- 1. Entidades encargadas de atender reportes urbanos
CREATE TABLE IF NOT EXISTS entidades (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    nombre VARCHAR(120) NOT NULL UNIQUE,
    activa BOOLEAN NOT NULL DEFAULT TRUE
) ENGINE=InnoDB;

-- 2. Categorías que conectan el tipo de incidencia con su entidad responsable
CREATE TABLE IF NOT EXISTS categorias (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    nombre VARCHAR(120) NOT NULL UNIQUE,
    entidad_id INT UNSIGNED NOT NULL,
    CONSTRAINT fk_categorias_entidad
        FOREIGN KEY (entidad_id) REFERENCES entidades(id)
        ON UPDATE CASCADE
        ON DELETE RESTRICT
) ENGINE=InnoDB;

-- 3. Usuarios registrados (opcional para reportes, ya que se admite modo anónimo)
CREATE TABLE IF NOT EXISTS usuarios (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    nombre VARCHAR(120) NOT NULL,
    email VARCHAR(150) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    rol ENUM('ciudadano', 'entidad', 'admin') NOT NULL DEFAULT 'ciudadano',
    creado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- 4. Reportes o tickets ciudadanos
CREATE TABLE IF NOT EXISTS reportes (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    codigo_seguimiento VARCHAR(24) NOT NULL UNIQUE,
    usuario_id INT UNSIGNED NULL,
    categoria_id INT UNSIGNED NOT NULL,
    entidad_id INT UNSIGNED NOT NULL,
    reporte_padre_id INT UNSIGNED NULL,
    apoyos INT UNSIGNED NOT NULL DEFAULT 1,
    descripcion TEXT NOT NULL,
    latitud DECIMAL(10, 8) NOT NULL,
    longitud DECIMAL(11, 8) NOT NULL,
    foto_url VARCHAR(255) NULL,
    estado ENUM('Recibido', 'En revisión', 'En reparación', 'Solucionado') NOT NULL DEFAULT 'Recibido',
    tiempo_estimado_horas INT UNSIGNED NULL DEFAULT NULL,
    creado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    actualizado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    fecha_resolucion DATETIME NULL,
    CONSTRAINT fk_reportes_usuario
        FOREIGN KEY (usuario_id) REFERENCES usuarios(id)
        ON UPDATE CASCADE
        ON DELETE SET NULL,
    CONSTRAINT fk_reportes_categoria
        FOREIGN KEY (categoria_id) REFERENCES categorias(id)
        ON UPDATE CASCADE
        ON DELETE RESTRICT,
    CONSTRAINT fk_reportes_entidad
        FOREIGN KEY (entidad_id) REFERENCES entidades(id)
        ON UPDATE CASCADE
        ON DELETE RESTRICT,
    CONSTRAINT fk_reportes_padre
        FOREIGN KEY (reporte_padre_id) REFERENCES reportes(id)
        ON UPDATE CASCADE
        ON DELETE SET NULL,
    INDEX idx_reportes_estado (estado),
    INDEX idx_reportes_coords (latitud, longitud),
    INDEX idx_reportes_entidad (entidad_id)
) ENGINE=InnoDB;

-- Datos iniciales mínimos para probar sin empezar en blanco
INSERT IGNORE INTO entidades (id, nombre) VALUES
    (1, 'Secretaría de Infraestructura'),
    (2, 'Empresa de Acueducto y Alcantarillado'),
    (3, 'Empresa de Energía'),
    (4, 'Gestión del Riesgo y Emergencias');

INSERT IGNORE INTO categorias (id, nombre, entidad_id) VALUES
    (1, 'Calles en mal estado / Baches', 1),
    (2, 'Sin agua / Fugas o alcantarillado', 2),
    (3, 'Cables colgando / Sin luz', 3),
    (4, 'Emergencias en viviendas / Deslizamientos', 4);