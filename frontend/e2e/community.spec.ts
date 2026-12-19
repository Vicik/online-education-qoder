import { expect, test } from '@playwright/test';
import { loginAsUser } from './helpers/auth';
import { uniqueSuffix } from './helpers/unique';

test('发帖、评论、回复并删除帖子', async ({ page }) => {
  await loginAsUser(page);
  // 本次唯一正文，避免历史帖子干扰断言
  const content = `E2E 学习心得 ${uniqueSuffix()}`;

  await page.goto('/community/new');
  // 发帖页正文现已使用普通 TextArea，按 placeholder 定位而非旧的 TipTap 编辑器
  await page.getByPlaceholder('请填写帖子内容').fill(content);
  await page.getByRole('button', { name: '发布' }).click();

  await expect(page).toHaveURL(/\/community\/\d+$/);
  await expect(page.getByText(content)).toBeVisible();

  // 一级评论（详情页评论框 placeholder 为「说两句吧~」，提交按钮文案为「回复」）
  await page.getByPlaceholder('说两句吧~').fill('E2E 评论');
  await page.locator('.post-detail-comments .comment-form-submit').click();
  await expect(page.getByText('E2E 评论')).toBeVisible();

  // 回复一级评论：展开回复框后提交，回复框提交按钮同样为「回复」
  await page.locator('.comment-action').first().click();
  await page.getByPlaceholder(/回复 @/).fill('E2E 回复');
  await page.locator('.comment-reply-form .comment-form-submit').click();
  // 新版回复区只渲染「@昵称」，不含「回复」前缀
  await expect(page.getByText('@学员小明')).toBeVisible();
  await expect(page.getByText('E2E 回复')).toBeVisible();

  // 删除帖子（级联删除评论与回复）
  await page.getByRole('button', { name: '删除帖子' }).click();
  await page.getByRole('button', { name: '确定' }).click();
  await expect(page).toHaveURL(/\/community$/);
  await expect(page.getByText(content)).toHaveCount(0);
});
