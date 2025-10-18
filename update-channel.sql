-- Verificar el canal actual
SELECT id, provider, display_phone_number, is_active 
FROM channels;

-- Actualizar el número de teléfono del canal (ajusta según tu número real)
UPDATE channels 
SET display_phone_number = '+51993184449',
    provider = 'meta'
WHERE is_active = true;

-- Verificar el cambio
SELECT id, provider, display_phone_number, is_active 
FROM channels;
