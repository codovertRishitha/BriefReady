import { generateQuestionsAndScope } from './questionsAndScopeService';
import {
  DependencyImpactItem,
  GeneratedClarificationQuestion,
  RequirementAnalysisResult,
} from './types';

export async function generateClarificationQuestions(
  originalRequest: string,
  analysis: RequirementAnalysisResult,
  dependencies: DependencyImpactItem[] = []
): Promise<GeneratedClarificationQuestion[]> {
  const result = await generateQuestionsAndScope(originalRequest, analysis, dependencies);
  return result.questions;
}
