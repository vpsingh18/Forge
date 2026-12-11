import Avatar from './Avatar'
import Card from './Card'
import './ProfileBanner.css'

/**
 * Shared identity header card used by Member Profile and UserProfile pages.
 */
export default function ProfileBanner({
    name,
    email,
    badges,
    rightMeta,
    className = '',
}) {
    return (
        <Card className={className}>
            <div className="ui-profile-banner">
                <div className="ui-profile-identity">
                    <Avatar name={name} size="xl" shape="rounded" />
                    <div>
                        <div className="ui-profile-name">{name}</div>
                        {email ? <div className="ui-profile-email font-mono">{email}</div> : null}
                        {badges ? <div className="ui-profile-badges">{badges}</div> : null}
                    </div>
                </div>
                {rightMeta ? <div className="ui-profile-meta">{rightMeta}</div> : null}
            </div>
        </Card>
    )
}
