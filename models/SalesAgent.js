import mongoose from "mongoose";

const salesAgentSchema = new mongoose.Schema({
  name: {
    type: String,
    required: [true, "Sales Agent name is required"],
  },
  email: {
    type: String,
    required: [true, "Sales Agent email is required"],
    unique: true,
  },
  avatar: {
    type: String,
    default: "",
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
});

export default mongoose.models.SalesAgent || mongoose.model("SalesAgent", salesAgentSchema);
