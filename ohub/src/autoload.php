<?php
declare(strict_types=1);

/** Chargeur de classes minimal (pas de Composer sur un cPanel mutualisé) : Ohub\Truc → src/Truc.php */
spl_autoload_register(static function (string $classe): void {
    if (!str_starts_with($classe, 'Ohub\\')) {
        return;
    }
    $fichier = __DIR__ . '/' . str_replace('\\', '/', substr($classe, 5)) . '.php';
    if (is_file($fichier)) {
        require $fichier;
    }
});
