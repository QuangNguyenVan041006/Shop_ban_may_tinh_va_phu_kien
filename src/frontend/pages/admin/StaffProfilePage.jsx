import React from "react";
import { useNavigate } from "react-router-dom";
import { UserRound, ShieldCheck } from "lucide-react";
import { useAdmin } from "../../components/admin/AdminCommon.jsx";
import { ProfileForm } from "../../components/account/ProfileForm.jsx";
import { ChangePasswordForm } from "../../components/account/ChangePasswordForm.jsx";
import { SessionList } from "../../components/account/SessionList.jsx";
import { workspaceRoleLabels } from "../../config/workspaces.js";
import { ButtonLink } from "../../components/common/Button.jsx";

export function StaffProfilePage() {
  const user = useAdmin(),
    navigate = useNavigate();
  return (
    <div className="staff-profile-page">
      <section className="panel admin-panel">
        <span className="admin-eyebrow">TÀI KHOẢN LÀM VIỆC</span>
        <h2>Hồ sơ nhân viên</h2>
        <p>Cập nhật thông tin cá nhân và bảo mật tài khoản làm việc của bạn.</p>
        <div className="staff-profile-grid">
          <div className="staff-profile-info">
            <ProfileForm
              key={user.id}
              user={user}
              onSaved={(updated) =>
                window.dispatchEvent(
                  new CustomEvent("pcshop:profile-changed", {
                    detail: updated,
                  }),
                )
              }
            />
          </div>
          <aside className="staff-identity-card">
            <span className="staff-identity-avatar">
              <UserRound size={36} />
            </span>
            <strong>{user.name}</strong>
            <span>{workspaceRoleLabels(user)}</span>
            <p>
              <ShieldCheck size={17} />
              Quyền làm việc được cấp theo vai trò của tài khoản.
            </p>
            <ButtonLink to="/admin" variant="outline">
              Về bàn làm việc
            </ButtonLink>
          </aside>
        </div>
      </section>
      <div className="staff-account-tools">
        <ChangePasswordForm
          onChanged={() =>
            navigate("/staff/login", {
              replace: true,
              state: {
                message:
                  "Đã đổi mật khẩu thành công. Vui lòng đăng nhập lại bằng mật khẩu mới.",
              },
            })
          }
        />
        <SessionList />
      </div>
    </div>
  );
}
