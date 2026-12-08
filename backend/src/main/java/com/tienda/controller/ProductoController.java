package com.tienda.controller;

import com.tienda.model.Producto;
import com.tienda.service.ProductoService;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.List;
import java.util.Map;
import java.util.Set;

@RestController
@RequestMapping("/api/productos")
@CrossOrigin
public class ProductoController {

    private final ProductoService productoService;

    @Value("${app.upload.dir:/var/www/tienda/uploads}")
    private String uploadDir;

    public ProductoController(ProductoService productoService) {
        this.productoService = productoService;
    }

    @GetMapping
    public ResponseEntity<List<Producto>> getAll() {
        return ResponseEntity.ok(productoService.listarTodos());
    }

    @GetMapping("/{id}")
    public ResponseEntity<?> getById(@PathVariable Long id) {
        return productoService.buscarPorId(id)
                .<ResponseEntity<?>>map(ResponseEntity::ok)
                .orElse(ResponseEntity.status(404).body(Map.of("mensaje", "Producto no encontrado con id: " + id)));
    }

    @GetMapping("/barcode/{codigo}")
    public ResponseEntity<?> getByCodigoBarras(@PathVariable String codigo) {
        return productoService.buscarPorCodigoBarras(codigo)
                .<ResponseEntity<?>>map(ResponseEntity::ok)
                .orElse(ResponseEntity.status(404).body(Map.of("mensaje", "Producto no encontrado con codigo de barras: " + codigo)));
    }

    @GetMapping("/buscar")
    public ResponseEntity<List<Producto>> buscarPorNombre(@RequestParam String nombre) {
        return ResponseEntity.ok(productoService.buscarPorNombre(nombre));
    }

    @GetMapping("/categoria/{categoriaId}")
    public ResponseEntity<List<Producto>> getByCategoria(@PathVariable Long categoriaId) {
        return ResponseEntity.ok(productoService.buscarPorCategoria(categoriaId));
    }

    @GetMapping("/bajo-stock")
    public ResponseEntity<List<Producto>> getBajoStock() {
        return ResponseEntity.ok(productoService.getProductosBajoStock());
    }

    @GetMapping("/lista-compras")
    public ResponseEntity<?> getListaCompras() {
        return ResponseEntity.ok(productoService.generarListaCompras());
    }

    @PostMapping
    public ResponseEntity<?> crear(@RequestBody Producto producto) {
        try {
            return ResponseEntity.ok(productoService.guardar(producto));
        } catch (Exception e) {
            return ResponseEntity.status(400).body(Map.of("mensaje", e.getMessage()));
        }
    }

    @PutMapping("/{id}")
    public ResponseEntity<?> actualizar(@PathVariable Long id, @RequestBody Producto producto) {
        return productoService.buscarPorId(id)
                .<ResponseEntity<?>>map(existing -> {
                    producto.setId(id);
                    try {
                        return ResponseEntity.ok(productoService.guardar(producto));
                    } catch (Exception e) {
                        return ResponseEntity.status(400).body(Map.of("mensaje", e.getMessage()));
                    }
                })
                .orElse(ResponseEntity.status(404).body(Map.of("mensaje", "Producto no encontrado con id: " + id)));
    }

    @PatchMapping("/{id}/stock")
    public ResponseEntity<?> actualizarStock(@PathVariable Long id, @RequestParam int cantidad) {
        try {
            productoService.actualizarStock(id, cantidad);
            return ResponseEntity.ok(Map.of("mensaje", "Stock actualizado correctamente"));
        } catch (Exception e) {
            return ResponseEntity.status(404).body(Map.of("mensaje", "Producto no encontrado con id: " + id));
        }
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<?> eliminar(@PathVariable Long id) {
        try {
            productoService.eliminar(id);
            return ResponseEntity.ok(Map.of("mensaje", "Producto eliminado correctamente"));
        } catch (Exception e) {
            return ResponseEntity.status(404).body(Map.of("mensaje", "Producto no encontrado con id: " + id));
        }
    }

    @PostMapping("/{id}/imagen")
    public ResponseEntity<?> subirImagen(@PathVariable Long id, @RequestParam("imagen") MultipartFile file) {
        return productoService.buscarPorId(id)
                .<ResponseEntity<?>>map(producto -> {
                    try {
                        // Validate file type
                        String contentType = file.getContentType();
                        Set<String> allowed = Set.of("image/jpeg", "image/png", "image/webp", "image/jpg");
                        if (contentType == null || !allowed.contains(contentType)) {
                            return ResponseEntity.badRequest().body(Map.of("mensaje", "Solo se permiten imagenes JPG, PNG o WEBP"));
                        }

                        // Create upload directory if not exists
                        Path uploadPath = Paths.get(uploadDir);
                        if (!Files.exists(uploadPath)) {
                            Files.createDirectories(uploadPath);
                        }

                        // Generate unique filename
                        String ext = contentType.equals("image/png") ? ".png" : contentType.equals("image/webp") ? ".webp" : ".jpg";
                        String fileName = "product_" + id + "_" + System.currentTimeMillis() + ext;
                        Path filePath = uploadPath.resolve(fileName);

                        // Delete old image if exists
                        if (producto.getImagenUrl() != null) {
                            try {
                                String oldFile = producto.getImagenUrl().replace("/uploads/", "");
                                Files.deleteIfExists(uploadPath.resolve(oldFile));
                            } catch (Exception ignored) {}
                        }

                        // Save file
                        Files.copy(file.getInputStream(), filePath);

                        // Update product
                        producto.setImagenUrl("/uploads/" + fileName);
                        productoService.guardar(producto);

                        return ResponseEntity.ok(Map.of(
                            "mensaje", "Imagen subida correctamente",
                            "imagenUrl", "/uploads/" + fileName
                        ));
                    } catch (IOException e) {
                        return ResponseEntity.status(500).body(Map.of("mensaje", "Error al guardar la imagen"));
                    }
                })
                .orElse(ResponseEntity.status(404).body(Map.of("mensaje", "Producto no encontrado")));
    }
}
