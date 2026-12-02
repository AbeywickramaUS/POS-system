const mongoose = require('mongoose');
mongoose.set('transactionAsyncLocalStorage', true);

const MONGO_URI = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/pos_system';

const connectDB = async () => {
  try {
    await mongoose.connect(MONGO_URI);
    const hello = await mongoose.connection.db.admin().command({ hello: 1 });
    if (!hello.setName) {
      throw new Error('MongoDB must run as a local replica set for safe sales. Run scripts/setup-mongo-replica.ps1 on the shop PC.');
    }
    console.log('✅ MongoDB connected successfully');
  } catch (error) {
    console.error('❌ MongoDB connection error:', error.message);
    console.error('Make sure MongoDB is running on localhost:27017');
    process.exit(1);
  }
};

module.exports = connectDB;
