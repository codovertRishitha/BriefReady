import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { NextFunction, Response } from 'express';
import mongoose from 'mongoose';
import { env } from '../config/env';
import { AuthenticatedRequest } from '../middleware/auth';
import { Analysis } from '../models/Analysis';
import { ClarificationQuestion } from '../models/ClarificationQuestion';
import { ProjectComment } from '../models/ProjectComment';
import { ProjectDecision } from '../models/ProjectDecision';
import { ScopeItem } from '../models/ScopeItem';
import { User } from '../models/User';
import { ForbiddenError } from '../utils/errors';
import { signToken } from '../utils/jwt';

const DEMO_SESSION_HOURS = 2;

function getCookieOptions() {
  const isProd = env.NODE_ENV === 'production';
  return {
    httpOnly: true,
    secure: isProd,
    sameSite: (isProd ? 'none' : 'lax') as 'none' | 'lax',
    maxAge: DEMO_SESSION_HOURS * 60 * 60 * 1000,
    path: '/',
  };
}

async function seedSyntheticDemoProjects(userId: mongoose.Types.ObjectId) {
  const analysis = await Analysis.create({
    userId,
    projectTitle: 'Synthetic Demo — Dental Clinic Booking Portal',
    originalRequest:
      'Build a patient portal where patients can book dental appointments online, receive reminders, and view upcoming visits. Doctors need a daily schedule view.',
    status: 'DRAFT',
    aiProvider: 'mock',
    inputSourceType: 'TEXT',
    confirmedRequirements: [
      {
        id: 'req-1',
        title: 'Online Appointment Booking',
        description: 'Patients can schedule dental appointments through the portal.',
        evidence: 'patients can book dental appointments online',
        evidenceVerified: true,
        category: 'Core',
        status: 'CONFIRMED',
      },
      {
        id: 'req-2',
        title: 'Doctor Daily Schedule',
        description: 'Doctors can view their daily appointment schedule.',
        evidence: 'Doctors need a daily schedule view',
        evidenceVerified: true,
        category: 'Core',
        status: 'CONFIRMED',
      },
    ],
    unclearRequirements: [
      {
        id: 'unc-1',
        title: 'Appointment Reminders',
        originalWording: 'receive reminders',
        evidenceVerified: true,
        whyUnclear: 'Reminder channels (email, SMS, push) and timing are unspecified.',
        ambiguityCategory: 'Notifications',
        unresolvedDetails: ['Channel selection', 'Reminder lead time'],
        potentialAssumptions: ['Assuming email-only reminders'],
      },
    ],
    missingInformation: [
      {
        id: 'miss-1',
        decision: 'Cancellation & rescheduling policy',
        whyItMatters: 'Determines calendar locking and notification logic.',
        potentialImpact: 'May affect booking state transitions.',
        relevantContext: 'Scheduling',
        priority: 'HIGH',
      },
    ],
    ambiguityAnalysis: [],
    assumptionAnalysis: [],
    dependencyAnalysis: [],
    finalBrief:
      '# Project Brief: Synthetic Demo — Dental Clinic Booking Portal\n\nThis is an isolated synthetic judge demo project.',
  });

  await ClarificationQuestion.insertMany([
    {
      analysisId: analysis._id,
      question: 'Should appointment reminders use email, SMS, or both?',
      category: 'Notifications',
      relatedRequirement: 'Appointment Reminders',
      whyItMatters: 'Determines SMS provider integration.',
      priority: 'HIGH',
      resolved: false,
      order: 1,
    },
    {
      analysisId: analysis._id,
      question: 'How many hours in advance can patients reschedule without penalty?',
      category: 'Business Rules',
      relatedRequirement: 'Online Appointment Booking',
      whyItMatters: 'Defines calendar modification rules.',
      priority: 'MEDIUM',
      resolved: false,
      order: 2,
    },
  ]);

  await ScopeItem.insertMany([
    {
      analysisId: analysis._id,
      title: 'Patient Booking Flow',
      description: 'Search available slots and confirm appointments.',
      whySuggested: 'Directly requested by client.',
      potentialBenefit: 'Reduces phone scheduling overhead.',
      relatedRequirement: 'Online Appointment Booking',
      category: 'Core',
      selected: true,
      isOptionalRecommendation: false,
      priority: 'HIGH',
      order: 1,
    },
    {
      analysisId: analysis._id,
      title: 'Two-Way SMS Reminders',
      description: 'Optional Twilio SMS confirmation & reminders.',
      whySuggested: 'Reduces no-show rate if SMS is approved.',
      potentialBenefit: 'Higher patient response rate.',
      relatedRequirement: 'Appointment Reminders',
      category: 'Enhancement',
      selected: false,
      isOptionalRecommendation: true,
      priority: 'MEDIUM',
      order: 2,
    },
  ]);

  await ProjectDecision.create({
    analysisId: analysis._id,
    decisionType: 'DECISION_NOTE',
    summary: 'Demo seeded with synthetic project data isolated strictly to this judge session.',
    decidedBy: userId,
  });

  return analysis;
}

export async function createDemoSession(
  _req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const id = crypto.randomBytes(8).toString('hex');
    const demoExpiresAt = new Date(Date.now() + DEMO_SESSION_HOURS * 60 * 60 * 1000);
    const randomPassword = crypto.randomBytes(24).toString('hex');
    const passwordHash = await bcrypt.hash(randomPassword, 10);

    const demoUser = await User.create({
      name: `Judge Demo (${id.slice(0, 4)})`,
      email: `demo+${id}@briefready.local`,
      passwordHash,
      isDemo: true,
      demoExpiresAt,
    });

    const seeded = await seedSyntheticDemoProjects(demoUser._id);
    const token = signToken(
      {
        userId: String(demoUser._id),
        email: demoUser.email,
      },
      `${DEMO_SESSION_HOURS}h`
    );

    res.cookie('briefready_token', token, getCookieOptions());
    res.status(201).json({
      success: true,
      data: {
        user: demoUser.toJSON(),
        token,
        isDemo: true,
        demoExpiresAt,
        seededAnalysisId: String(seeded._id),
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function resetDemoSession(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const user = await User.findById(req.user!.id);
    if (!user || !user.isDemo) {
      throw new ForbiddenError('Reset is permitted only for isolated judge demo sessions');
    }

    const userAnalyses = await Analysis.find({ userId: user._id }).select('_id');
    const ids = userAnalyses.map((a) => a._id);

    if (ids.length > 0) {
      await Promise.all([
        ClarificationQuestion.deleteMany({ analysisId: { $in: ids } }),
        ScopeItem.deleteMany({ analysisId: { $in: ids } }),
        ProjectComment.deleteMany({ analysisId: { $in: ids } }),
        ProjectDecision.deleteMany({ analysisId: { $in: ids } }),
        Analysis.deleteMany({ _id: { $in: ids }, userId: user._id }),
      ]);
    }

    const seeded = await seedSyntheticDemoProjects(user._id);
    res.json({
      success: true,
      data: {
        reset: true,
        seededAnalysisId: String(seeded._id),
      },
    });
  } catch (err) {
    next(err);
  }
}
