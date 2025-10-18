// Simple connection test script
import pg from 'pg';
import { config } from 'dotenv';

config();

const { Pool } = pg;

async function testConnection() {
  console.log('🔍 Testing database connection...\n');
  console.log('DATABASE_URL:', process.env.DATABASE_URL?.replace(/:[^:@]+@/, ':****@'));
  console.log('');

  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
  });

  try {
    console.log('Connecting...');
    const client = await pool.connect();
    console.log('✅ Connected successfully!\n');

    // Test query
    const result = await client.query('SELECT current_database(), version()');
    console.log('Database:', result.rows[0].current_database);
    console.log('Version:', result.rows[0].version.split(',')[0]);
    console.log('');

    // Check tables
    const tables = await client.query(`
      SELECT table_name 
      FROM information_schema.tables 
      WHERE table_schema = 'public' 
      ORDER BY table_name
    `);
    
    console.log(`Found ${tables.rows.length} tables:`);
    tables.rows.forEach(row => {
      console.log(`  - ${row.table_name}`);
    });

    client.release();
    await pool.end();
    
    console.log('\n✅ Connection test PASSED!');
    process.exit(0);
  } catch (error) {
    console.error('\n❌ Connection test FAILED!');
    console.error('Error:', error.message);
    console.error('\nCheck your .env configuration');
    await pool.end();
    process.exit(1);
  }
}

testConnection();
