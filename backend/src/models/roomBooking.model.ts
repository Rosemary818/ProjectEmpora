import mongoose, { Document, Schema } from 'mongoose';

export interface IRoomBooking extends Document {
  title: string;
  meetingType: 'Team Meeting' | 'Client Meeting' | 'Individual Meeting';
  roomId: mongoose.Types.ObjectId;
  createdBy: mongoose.Types.ObjectId;
  participants: mongoose.Types.ObjectId[];
  clientName?: string;
  clientContact?: string;
  date: Date;
  startTime: string; // "HH:mm"
  endTime: string; // "HH:mm"
  visitorId?: mongoose.Types.ObjectId;
  preferredCapacity?: number;
  preferredRoomId?: mongoose.Types.ObjectId;
  status: 'Upcoming' | 'Ongoing' | 'Completed' | 'Cancelled';
  createdAt: Date;
  updatedAt: Date;
}

const roomBookingSchema = new Schema<IRoomBooking>(
  {
    title: {
      type: String,
      required: true,
      trim: true,
    },
    meetingType: {
      type: String,
      required: true,
      enum: ['Team Meeting', 'Client Meeting', 'Individual Meeting'],
    },
    roomId: {
      type: Schema.Types.ObjectId,
      ref: 'Room',
      required: true,
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    participants: [
      {
        type: Schema.Types.ObjectId,
        ref: 'User',
      }
    ],
    clientName: {
      type: String,
      trim: true,
    },
    clientContact: {
      type: String,
      trim: true,
    },
    date: {
      type: Date,
      required: true,
      validate: {
        validator: function (this: any, val: Date) {
          if (this && this.isNew === false) {
            return true;
          }
          if (!val) return false;
          const today = new Date();
          today.setHours(0, 0, 0, 0);

          let year: number;
          let month: number;
          let day: number;

          if (typeof val === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(val)) {
            const [y, m, d] = (val as string).split('-').map(Number);
            year = y;
            month = m - 1;
            day = d;
          } else {
            const d = new Date(val);
            if (isNaN(d.getTime())) return false;
            year = d.getFullYear();
            month = d.getMonth();
            day = d.getDate();
          }

          const bookingDate = new Date(year, month, day, 0, 0, 0, 0);
          return bookingDate.getTime() >= today.getTime();
        },
        message: 'Cannot book a meeting room for a past date',
      },
    },
    startTime: {
      type: String,
      required: true,
    },
    endTime: {
      type: String,
      required: true,
    },
    visitorId: {
      type: Schema.Types.ObjectId,
      ref: 'Visitor',
    },
    preferredCapacity: {
      type: Number,
    },
    preferredRoomId: {
      type: Schema.Types.ObjectId,
      ref: 'Room',
    },
    status: {
      type: String,
      enum: ['Upcoming', 'Ongoing', 'Completed', 'Cancelled'],
      default: 'Upcoming',
    }
  },
  {
    timestamps: true,
  }
);

export const RoomBooking = mongoose.model<IRoomBooking>('RoomBooking', roomBookingSchema);
