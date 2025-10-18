import { db } from '../src/db/client.js';
import { channels } from '../src/db/schema.js';
import { eq } from 'drizzle-orm';

async function updateChannel() {
  try {
    console.log('📞 Actualizando número de teléfono del canal...\n');

    // Mostrar canales actuales
    const currentChannels = await db.select().from(channels);
    console.log('Canales actuales:');
    currentChannels.forEach((ch) => {
      console.log(`  - ID: ${ch.id}`);
      console.log(`    Provider: ${ch.provider}`);
      console.log(`    Número: ${ch.displayPhoneNumber}`);
      console.log(`    Activo: ${ch.isActive}\n`);
    });

    // Actualizar el canal activo con el número de WhatsApp Business
    const NEW_PHONE = '+51993184449'; // El número que aparece en tus webhooks

    const result = await db
      .update(channels)
      .set({
        displayPhoneNumber: NEW_PHONE,
        provider: 'meta', // Cambiar a 'meta' ya que usas Meta Cloud API
      })
      .where(eq(channels.isActive, true))
      .returning();

    if (result.length > 0) {
      console.log('✅ Canal actualizado exitosamente:');
      result.forEach((ch) => {
        console.log(`  - ID: ${ch.id}`);
        console.log(`    Provider: ${ch.provider}`);
        console.log(`    Número: ${ch.displayPhoneNumber}`);
      });
    } else {
      console.log('⚠️  No se encontró ningún canal activo para actualizar');
    }

    process.exit(0);
  } catch (error) {
    console.error('❌ Error:', error);
    process.exit(1);
  }
}

updateChannel();
